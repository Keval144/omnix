import os
from unittest.mock import patch

import pytest

from services.execution_service import (
    MAX_OUTPUT_CHARS,
    SandboxUnavailableError,
    SandboxValidationError,
    _execute_in_subprocess,
    execute_cell_async,
    get_execution_status,
    validate_cell_code,
)


def _mock_settings(**overrides):
    class FakeSettings:
        execution_sandbox_mode = "disabled"
        e2b_api_key = None
        e2b_api_url = "https://api.e2b.dev"
        cell_exec_timeout_seconds = 5
        cell_exec_max_memory_mb = 512
        cell_exec_rate_limit_per_min = 10

    s = FakeSettings()
    for k, v in overrides.items():
        setattr(s, k, v)
    return s


@pytest.mark.asyncio
async def test_execution_disabled_by_default():
    with patch("services.execution_service.get_settings", return_value=_mock_settings()):
        status = get_execution_status()
        assert status["enabled"] is False
        assert status["mode"] == "disabled"
        with pytest.raises(SandboxUnavailableError):
            await execute_cell_async("print(1 + 1)")


@pytest.mark.parametrize(
    "bad_code",
    [
        "import os\nprint(os.environ)",
        "import subprocess\nsubprocess.run(['id'])",
        "from pathlib import Path\nprint(Path('.').iterdir())",
        "import socket",
        "eval('1+1')",
        "exec('x=1')",
        "__import__('os')",
        "open('/etc/passwd').read()",
        "x = ().__class__.__subclasses__()",
    ],
)
def test_validate_cell_code_blocks_dangerous_constructs(bad_code):
    with pytest.raises(SandboxValidationError):
        validate_cell_code(bad_code)


def test_validate_cell_code_allows_safe_data_science_code():
    validate_cell_code("import pandas as pd\nimport numpy as np\nx = [1, 2, 3]\nprint(sum(x))")


@pytest.mark.asyncio
async def test_subprocess_sandbox_runs_safe_code():
    with patch(
        "services.execution_service.get_settings",
        return_value=_mock_settings(execution_sandbox_mode="subprocess"),
    ):
        result = await execute_cell_async("x = 2 + 3\nprint('hello', x)")
        assert result.sandbox_mode == "subprocess"
        assert result.error is None
        assert result.timed_out is False
        assert "hello 5" in result.stdout
        assert result.duration_ms >= 0


@pytest.mark.asyncio
async def test_subprocess_sandbox_strips_secrets_from_env():
    with patch.dict(os.environ, {"IFLOW_API_KEY": "super-secret-key", "DATABASE_URL": "postgres://secret"}):
        result = await _execute_in_subprocess(
            "import os\nprint('KEY=' + repr(os.environ.get('IFLOW_API_KEY')))\nprint('DB=' + repr(os.environ.get('DATABASE_URL')))",
            timeout_seconds=5,
            max_memory_mb=512,
        )
        assert "KEY=None" in result.stdout
        assert "DB=None" in result.stdout
        assert "super-secret-key" not in result.stdout
        assert "postgres://secret" not in result.stdout


@pytest.mark.asyncio
async def test_subprocess_sandbox_enforces_timeout():
    with patch(
        "services.execution_service.get_settings",
        return_value=_mock_settings(execution_sandbox_mode="subprocess", cell_exec_timeout_seconds=1),
    ):
        result = await execute_cell_async("while True:\n    pass", timeout_seconds=1)
        assert result.timed_out is True
        assert result.error is not None
        assert "timed out" in result.error.lower()


@pytest.mark.asyncio
async def test_subprocess_sandbox_truncates_large_output():
    with patch(
        "services.execution_service.get_settings",
        return_value=_mock_settings(execution_sandbox_mode="subprocess"),
    ):
        result = await execute_cell_async(f"print('a' * {MAX_OUTPUT_CHARS + 5000})")
        assert result.error is None
        assert "truncated" in result.stdout.lower()
