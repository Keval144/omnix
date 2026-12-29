"""Safe, sandboxed cell-by-cell Python execution service.

Security model:
- Default mode is ``disabled`` so untrusted LLM-generated code is never executed inside the
  FastAPI web process on Render or in production without a real sandbox.
- ``e2b`` mode executes each cell inside an isolated Firecracker microVM via E2B's REST API,
  with strict timeouts and automatic teardown in ``finally``.
- ``subprocess`` mode (explicit opt-in only, e.g. local dev) executes in an isolated empty
  temporary directory with a stripped environment (zero app secrets), Linux ``resource`` limits
  (memory, CPU time, file size), a hard timeout that kills the entire process group, and
  capped stdout/stderr.

Static AST validation is applied as defense-in-depth to reject obvious dangerous constructs
early, never as the primary security boundary.
"""

from __future__ import annotations

import ast
import asyncio
import base64
import json
import logging
import os
import signal
import sys
import tempfile
import textwrap
import time
from dataclasses import dataclass, field
from pathlib import Path

import httpx

from config import get_settings

logger = logging.getLogger(__name__)

MAX_OUTPUT_CHARS = 64 * 1024
MAX_IMAGES = 3
MAX_CODE_CHARS = 20_000

_BLOCKED_IMPORTS = frozenset(
    {
        "builtins",
        "ctypes",
        "fcntl",
        "gc",
        "http",
        "httpx",
        "importlib",
        "inspect",
        "multiprocessing",
        "os",
        "pathlib",
        "pty",
        "requests",
        "resource",
        "shutil",
        "signal",
        "socket",
        "ssl",
        "subprocess",
        "sys",
        "tempfile",
        "threading",
        "urllib",
        "webbrowser",
    }
)

_BLOCKED_CALLS = frozenset({"__import__", "compile", "eval", "exec", "input", "open"})


class SandboxUnavailableError(RuntimeError):
    """Raised when server-side cell execution is disabled or not configured."""


class SandboxValidationError(ValueError):
    """Raised when submitted code fails static defense-in-depth safety checks."""


@dataclass
class CellExecutionOutput:
    sandbox_mode: str
    stdout: str = ""
    stderr: str = ""
    images: list[str] = field(default_factory=list)
    error: str | None = None
    duration_ms: int = 0
    timed_out: bool = False


def get_effective_sandbox_mode() -> str:
    """Resolve the active execution sandbox backend from settings."""
    settings = get_settings()
    raw = (settings.execution_sandbox_mode or "disabled").strip().lower()
    if raw == "e2b":
        return "e2b" if (settings.e2b_api_key and settings.e2b_api_key.strip()) else "disabled"
    if raw == "auto":
        return "e2b" if (settings.e2b_api_key and settings.e2b_api_key.strip()) else "disabled"
    if raw == "subprocess":
        return "subprocess"
    return "disabled"


def get_execution_status() -> dict:
    settings = get_settings()
    mode = get_effective_sandbox_mode()
    gpu_url = getattr(settings, "gpu_worker_url", None)
    gpu_key = getattr(settings, "gpu_worker_api_key", None)
    return {
        "enabled": mode != "disabled",
        "mode": mode,
        "timeout_seconds": settings.cell_exec_timeout_seconds,
        "max_memory_mb": settings.cell_exec_max_memory_mb,
        "rate_limit_per_min": settings.cell_exec_rate_limit_per_min,
        "gpu_worker_configured": bool(
            isinstance(gpu_url, str) and gpu_url.strip()
            and isinstance(gpu_key, str) and gpu_key.strip()
        ),
    }


def _truncate(text: str, limit: int = MAX_OUTPUT_CHARS) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + f"\n... [output truncated at {limit} characters]"


def validate_cell_code(code: str) -> None:
    """Defense-in-depth AST check rejecting clearly dangerous imports/calls before execution."""
    if not code or not code.strip():
        raise SandboxValidationError("Cell code cannot be empty.")
    if len(code) > MAX_CODE_CHARS:
        raise SandboxValidationError(f"Cell code exceeds maximum allowed length of {MAX_CODE_CHARS} characters.")

    try:
        tree = ast.parse(code)
    except SyntaxError:
        # Allow syntax errors to execute so the sandbox returns a real Python traceback to the user/auto-heal.
        return

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".", 1)[0]
                if root in _BLOCKED_IMPORTS:
                    raise SandboxValidationError(
                        f"Import '{alias.name}' is blocked in the server sandbox. Run locally or in Google Colab if needed."
                    )
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                root = node.module.split(".", 1)[0]
                if root in _BLOCKED_IMPORTS:
                    raise SandboxValidationError(
                        f"Import from '{node.module}' is blocked in the server sandbox. Run locally or in Google Colab if needed."
                    )
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in _BLOCKED_CALLS:
                raise SandboxValidationError(
                    f"Call to '{node.func.id}()' is blocked in the server sandbox."
                )
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__") and node.attr.endswith("__"):
            if node.attr in {"__subclasses__", "__globals__", "__builtins__", "__code__", "__class__"}:
                raise SandboxValidationError(
                    f"Attribute access '{node.attr}' is blocked in the server sandbox."
                )


def _build_runner_script(user_code: str, max_images: int = MAX_IMAGES) -> str:
    """Build a self-contained wrapper that captures stdout, stderr, traceback, and matplotlib PNGs."""
    encoded_code = base64.b64encode(user_code.encode("utf-8")).decode("ascii")
    return textwrap.dedent(
        f"""
        import base64
        import contextlib
        import io
        import json
        import traceback

        _STDOUT = io.StringIO()
        _STDERR = io.StringIO()
        _IMAGES = []
        _ERROR = None

        try:
            import matplotlib
            matplotlib.use("Agg")
            import matplotlib.pyplot as _plt
            _HAS_MPL = True
        except Exception:
            _HAS_MPL = False
            _plt = None

        _CODE = base64.b64decode("{encoded_code}").decode("utf-8")
        _NS = {{"__name__": "__main__"}}

        try:
            with contextlib.redirect_stdout(_STDOUT), contextlib.redirect_stderr(_STDERR):
                exec(compile(_CODE, "<cell>", "exec"), _NS, _NS)
            if _HAS_MPL and _plt is not None:
                for _num in _plt.get_fignums()[:{max_images}]:
                    _fig = _plt.figure(_num)
                    _buf = io.BytesIO()
                    _fig.savefig(_buf, format="png", bbox_inches="tight")
                    _buf.seek(0)
                    _IMAGES.append("data:image/png;base64," + base64.b64encode(_buf.read()).decode("ascii"))
                _plt.close("all")
        except Exception:
            _ERROR = traceback.format_exc()

        print(json.dumps({{
            "stdout": _STDOUT.getvalue(),
            "stderr": _STDERR.getvalue(),
            "images": _IMAGES,
            "error": _ERROR,
        }}))
        """
    ).strip()


def _make_resource_limiter(max_memory_mb: int, timeout_seconds: int):
    """Return a preexec_fn that applies POSIX resource limits to the child process."""

    def _apply_limits() -> None:
        os.setsid()
        try:
            import resource

            mem_bytes = max(128, max_memory_mb) * 1024 * 1024
            cpu_limit = max(2, timeout_seconds)
            file_bytes = 10 * 1024 * 1024  # 10 MiB max file write

            resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit, cpu_limit))
            resource.setrlimit(resource.RLIMIT_FSIZE, (file_bytes, file_bytes))
            # Best-effort virtual memory cap (some numpy/openblas builds reserve large VA spaces).
            try:
                resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
            except (ValueError, OSError):
                pass
        except Exception:
            pass

    return _apply_limits


async def _execute_in_subprocess(
    code: str,
    timeout_seconds: int,
    max_memory_mb: int,
    dataset_bytes: bytes | None = None,
    dataset_filename: str | None = None,
) -> CellExecutionOutput:
    started = time.perf_counter()
    wrapper_script = _build_runner_script(code)

    with tempfile.TemporaryDirectory(prefix="omnix_sandbox_") as tmp_dir:
        runner_path = os.path.join(tmp_dir, "_runner.py")
        Path(runner_path).write_text(wrapper_script, encoding="utf-8")

        if dataset_bytes is not None and dataset_filename:
            safe_name = Path(dataset_filename).name
            if safe_name:
                Path(os.path.join(tmp_dir, safe_name)).write_bytes(dataset_bytes)

        # Stripped environment: ZERO app secrets (IFLOW_API_KEY, DATABASE_URL, S3_*, REDIS_URL).
        sandbox_env = {
            "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
            "HOME": tmp_dir,
            "TMPDIR": tmp_dir,
            "MPLBACKEND": "Agg",
            "OPENBLAS_NUM_THREADS": "1",
            "OMP_NUM_THREADS": "1",
            "MKL_NUM_THREADS": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
        }

        proc = await asyncio.create_subprocess_exec(
            sys.executable,
            "-I",
            runner_path,
            cwd=tmp_dir,
            env=sandbox_env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            preexec_fn=_make_resource_limiter(max_memory_mb, timeout_seconds) if os.name == "posix" else None,
        )

        timed_out = False
        try:
            raw_stdout, raw_stderr = await asyncio.wait_for(
                proc.communicate(),
                timeout=max(1, timeout_seconds),
            )
        except asyncio.TimeoutError:
            timed_out = True
            try:
                if os.name == "posix":
                    os.killpg(proc.pid, signal.SIGKILL)
                else:
                    proc.kill()
            except ProcessLookupError:
                pass
            raw_stdout, raw_stderr = await proc.communicate()

        duration_ms = int((time.perf_counter() - started) * 1000)

        if timed_out:
            return CellExecutionOutput(
                sandbox_mode="subprocess",
                error=f"Execution timed out after {timeout_seconds}s and the sandbox process was killed.",
                duration_ms=duration_ms,
                timed_out=True,
            )

        stdout_text = raw_stdout.decode("utf-8", errors="replace").strip()
        stderr_text = raw_stderr.decode("utf-8", errors="replace").strip()

        if stdout_text:
            last_line = stdout_text.splitlines()[-1]
            try:
                parsed = json.loads(last_line)
                return CellExecutionOutput(
                    sandbox_mode="subprocess",
                    stdout=_truncate(str(parsed.get("stdout") or "")),
                    stderr=_truncate(str(parsed.get("stderr") or stderr_text)),
                    images=list(parsed.get("images") or [])[:MAX_IMAGES],
                    error=_truncate(str(parsed["error"])) if parsed.get("error") else None,
                    duration_ms=duration_ms,
                )
            except json.JSONDecodeError:
                pass

        return CellExecutionOutput(
            sandbox_mode="subprocess",
            stdout=_truncate(stdout_text),
            stderr=_truncate(stderr_text),
            error=(
                f"Sandbox process exited with code {proc.returncode}"
                if proc.returncode not in (0, None)
                else None
            ),
            duration_ms=duration_ms,
        )


async def _execute_in_e2b(
    code: str,
    timeout_seconds: int,
) -> CellExecutionOutput:
    """Execute a cell inside an isolated E2B Firecracker microVM and always tear it down."""
    settings = get_settings()
    api_key = (settings.e2b_api_key or "").strip()
    if not api_key:
        raise SandboxUnavailableError("E2B_API_KEY is not configured.")

    base_url = settings.e2b_api_url.rstrip("/")
    headers = {"X-API-Key": api_key, "Content-Type": "application/json"}
    started = time.perf_counter()
    sandbox_id: str | None = None

    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout=timeout_seconds + 15.0, connect=8.0)) as client:
        try:
            create_resp = await client.post(
                f"{base_url}/sandboxes",
                headers=headers,
                json={
                    "templateID": "code-interpreter-v1",
                    "timeout": max(30, timeout_seconds + 20),
                },
            )
            if create_resp.status_code not in (200, 201):
                raise RuntimeError(
                    f"E2B sandbox creation failed ({create_resp.status_code}): {create_resp.text[:300]}"
                )
            sandbox_data = create_resp.json()
            sandbox_id = sandbox_data.get("sandboxID") or sandbox_data.get("sandboxId")
            envd_domain = sandbox_data.get("domain") or "e2b.dev"
            envd_url = f"https://49999-{sandbox_id}.{envd_domain}/execute"

            exec_resp = await client.post(
                envd_url,
                headers={"Content-Type": "application/json"},
                json={"code": code},
                timeout=httpx.Timeout(timeout=max(5.0, float(timeout_seconds)), connect=8.0),
            )
            duration_ms = int((time.perf_counter() - started) * 1000)

            if exec_resp.status_code != 200:
                return CellExecutionOutput(
                    sandbox_mode="e2b",
                    error=f"E2B execution failed ({exec_resp.status_code}): {exec_resp.text[:400]}",
                    duration_ms=duration_ms,
                )

            stdout_lines: list[str] = []
            stderr_lines: list[str] = []
            images: list[str] = []
            error_text: str | None = None

            for line in exec_resp.text.splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue
                ev_type = event.get("type")
                if ev_type == "stdout":
                    stdout_lines.append(str(event.get("text", "")))
                elif ev_type == "stderr":
                    stderr_lines.append(str(event.get("text", "")))
                elif ev_type == "result" and isinstance(event.get("png"), str):
                    if len(images) < MAX_IMAGES:
                        images.append(f"data:image/png;base64,{event['png']}")
                elif ev_type == "error":
                    error_text = str(event.get("traceback") or event.get("value") or event.get("name") or "Execution error")

            return CellExecutionOutput(
                sandbox_mode="e2b",
                stdout=_truncate("".join(stdout_lines)),
                stderr=_truncate("".join(stderr_lines)),
                images=images,
                error=_truncate(error_text) if error_text else None,
                duration_ms=duration_ms,
            )
        except httpx.TimeoutException:
            return CellExecutionOutput(
                sandbox_mode="e2b",
                error=f"Execution timed out after {timeout_seconds}s in microVM sandbox.",
                duration_ms=int((time.perf_counter() - started) * 1000),
                timed_out=True,
            )
        finally:
            if sandbox_id:
                try:
                    await client.delete(f"{base_url}/sandboxes/{sandbox_id}", headers=headers, timeout=5.0)
                except Exception as exc:
                    logger.debug(f"Failed to delete E2B sandbox {sandbox_id}: {exc}")


async def execute_cell_async(
    code: str,
    dataset_bytes: bytes | None = None,
    dataset_filename: str | None = None,
    timeout_seconds: int | None = None,
    max_memory_mb: int | None = None,
) -> CellExecutionOutput:
    """Safely execute a single Python cell using the configured sandbox backend."""
    mode = get_effective_sandbox_mode()
    if mode == "disabled":
        raise SandboxUnavailableError(
            "Server-side cell execution is disabled for security on this server. "
            "Use the in-browser Pyodide sandbox, or configure E2B_API_KEY + EXECUTION_SANDBOX_MODE=e2b "
            "for isolated microVM execution."
        )

    validate_cell_code(code)

    settings = get_settings()
    resolved_timeout = max(1, min(timeout_seconds or settings.cell_exec_timeout_seconds, 60))
    resolved_mem = max(128, min(max_memory_mb or settings.cell_exec_max_memory_mb, 2048))

    if mode == "e2b":
        return await _execute_in_e2b(code, timeout_seconds=resolved_timeout)
    return await _execute_in_subprocess(
        code,
        timeout_seconds=resolved_timeout,
        max_memory_mb=resolved_mem,
        dataset_bytes=dataset_bytes,
        dataset_filename=dataset_filename,
    )
