import asyncio
import json
import logging
import time

import httpx

from config import get_settings

logger = logging.getLogger(__name__)

MAX_RETRIES = 3
RETRY_DELAYS = [1, 3, 6]
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}
_LLM_TIMEOUT = httpx.Timeout(timeout=60.0, connect=10.0)
_LLM_LIMITS = httpx.Limits(max_connections=50, max_keepalive_connections=20)

_async_client: httpx.AsyncClient | None = None
_async_client_loop: asyncio.AbstractEventLoop | None = None


def _use_env_proxy() -> bool:
    return get_settings().iflow_use_env_proxy


def _build_headers() -> dict[str, str]:
    api_key = get_settings().iflow_api_key
    if not api_key:
        raise RuntimeError("IFLOW_API_KEY is not configured")
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _build_payload(
    prompt: str = "",
    system_prompt: str = "You are a helpful assistant.",
    stream: bool = False,
    temperature: float = 0.0,
    messages: list[dict[str, str]] | None = None,
    max_tokens: int | None = None,
    json_mode: bool = False,
) -> dict:
    if messages is not None:
        api_messages = [{"role": "system", "content": system_prompt}, *messages]
    else:
        api_messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ]
    payload: dict = {
        "model": get_settings().iflow_model,
        "messages": api_messages,
        "temperature": temperature,
    }
    if max_tokens is not None:
        payload["max_tokens"] = max_tokens
    if json_mode and not stream:
        payload["response_format"] = {"type": "json_object"}
    if stream:
        payload["stream"] = True
        payload["stream_options"] = {"include_usage": True}
    return payload


class _RetryableLLMError(RuntimeError):
    pass


async def get_async_http_client() -> httpx.AsyncClient:
    """Return a shared, keep-alive httpx.AsyncClient bound to the current loop."""
    global _async_client, _async_client_loop
    loop = asyncio.get_running_loop()
    if _async_client is None or _async_client.is_closed or _async_client_loop is not loop:
        if _async_client is not None and not _async_client.is_closed:
            try:
                await _async_client.aclose()
            except Exception:
                pass
        _async_client = httpx.AsyncClient(
            timeout=_LLM_TIMEOUT,
            limits=_LLM_LIMITS,
            trust_env=_use_env_proxy(),
        )
        _async_client_loop = loop
    return _async_client


async def close_async_http_client() -> None:
    """Close the shared httpx.AsyncClient on application shutdown."""
    global _async_client, _async_client_loop
    if _async_client is not None and not _async_client.is_closed:
        await _async_client.aclose()
    _async_client = None
    _async_client_loop = None


class IFlowClient:
    @staticmethod
    def generate(
        prompt: str = "",
        system_prompt: str = "You are a helpful assistant.",
        temperature: float = 0.0,
        messages: list[dict[str, str]] | None = None,
    ) -> str:
        headers = _build_headers()
        payload = _build_payload(
            prompt,
            system_prompt,
            stream=False,
            temperature=temperature,
            messages=messages,
        )

        last_error: Exception | None = None
        with httpx.Client(timeout=_LLM_TIMEOUT, trust_env=_use_env_proxy()) as client:
            for attempt in range(MAX_RETRIES):
                try:
                    response = client.post(get_settings().iflow_api_url, headers=headers, json=payload)

                    if response.status_code in RETRYABLE_STATUS_CODES:
                        raise _RetryableLLMError(
                            f"LLM transient status {response.status_code}: {response.text[:300]}"
                        )
                    if response.status_code != 200:
                        raise RuntimeError(f"LLM request failed ({response.status_code}): {response.text}")

                    try:
                        result = response.json()
                    except Exception as exc:
                        raise RuntimeError(
                            f"LLM returned a non-JSON response with status {response.status_code}"
                        ) from exc

                    if isinstance(result, dict) and "choices" not in result:
                        error_message = result.get("msg") or result.get("message") or response.text
                        raise RuntimeError(f"LLM provider error: {error_message}")

                    try:
                        message = result["choices"][0]["message"]
                        return message.get("content") or ""
                    except (KeyError, IndexError, TypeError) as exc:
                        raise RuntimeError("LLM response did not contain a valid message") from exc

                except (_RetryableLLMError, httpx.TransportError, httpx.TimeoutException) as exc:
                    last_error = exc
                    if attempt < MAX_RETRIES - 1:
                        delay = RETRY_DELAYS[attempt]
                        logger.warning(
                            f"LLM request failed (attempt {attempt + 1}/{MAX_RETRIES}), retrying in {delay}s: {type(exc).__name__}: {exc}"
                        )
                        time.sleep(delay)
                        continue
                except Exception as exc:
                    last_error = exc
                    break

        raise RuntimeError(
            f"LLM request failed after {MAX_RETRIES} retries: {type(last_error).__name__}: {last_error}"
        )

    @staticmethod
    async def generate_async(
        prompt: str = "",
        system_prompt: str = "You are a helpful assistant.",
        temperature: float = 0.0,
        messages: list[dict[str, str]] | None = None,
        max_tokens: int | None = None,
        json_mode: bool = False,
        timeout: float | None = None,
        max_retries: int | None = None,
    ) -> str:
        content, _ = await IFlowClient.generate_with_usage_async(
            prompt,
            system_prompt,
            temperature=temperature,
            messages=messages,
            max_tokens=max_tokens,
            json_mode=json_mode,
            timeout=timeout,
            max_retries=max_retries,
        )
        return content

    @staticmethod
    async def generate_with_usage_async(
        prompt: str = "",
        system_prompt: str = "You are a helpful assistant.",
        temperature: float = 0.0,
        messages: list[dict[str, str]] | None = None,
        max_tokens: int | None = None,
        json_mode: bool = False,
        timeout: float | None = None,
        max_retries: int | None = None,
    ) -> tuple[str, dict | None]:
        headers = _build_headers()
        payload = _build_payload(
            prompt,
            system_prompt,
            stream=False,
            temperature=temperature,
            messages=messages,
            max_tokens=max_tokens,
            json_mode=json_mode,
        )
        client = await get_async_http_client()
        retries = MAX_RETRIES if max_retries is None else max(1, max_retries)
        req_timeout = httpx.Timeout(timeout=timeout, connect=10.0) if timeout is not None else _LLM_TIMEOUT

        last_error: Exception | None = None
        for attempt in range(retries):
            try:
                response = await client.post(
                    get_settings().iflow_api_url,
                    headers=headers,
                    json=payload,
                    timeout=req_timeout,
                )

                # Some OpenAI-compatible providers reject response_format; retry once without it.
                if (
                    response.status_code == 400
                    and "response_format" in payload
                    and "response_format" in response.text.lower()
                ):
                    payload.pop("response_format", None)
                    response = await client.post(
                        get_settings().iflow_api_url,
                        headers=headers,
                        json=payload,
                        timeout=req_timeout,
                    )

                if response.status_code in RETRYABLE_STATUS_CODES:
                    raise _RetryableLLMError(
                        f"LLM transient status {response.status_code}: {response.text[:300]}"
                    )
                if response.status_code != 200:
                    raise RuntimeError(f"LLM request failed ({response.status_code}): {response.text}")

                result = response.json()
                if isinstance(result, dict) and "choices" not in result:
                    error_message = result.get("msg") or result.get("message") or response.text
                    raise RuntimeError(f"LLM provider error: {error_message}")

                message = result["choices"][0]["message"]
                usage = result.get("usage") if isinstance(result.get("usage"), dict) else None
                return message.get("content") or "", usage

            except (_RetryableLLMError, httpx.TransportError, httpx.TimeoutException) as exc:
                last_error = exc
                if attempt < retries - 1:
                    delay = RETRY_DELAYS[min(attempt, len(RETRY_DELAYS) - 1)]
                    logger.warning(
                        f"LLM async request failed (attempt {attempt + 1}/{retries}), retrying in {delay}s: {type(exc).__name__}: {exc}"
                    )
                    await asyncio.sleep(delay)
                    continue
            except Exception as exc:
                last_error = exc
                break

        raise RuntimeError(
            f"LLM request failed after {retries} retries: {type(last_error).__name__}: {last_error}"
        )

    @staticmethod
    async def generate_stream_async(
        prompt: str = "",
        system_prompt: str = "You are a helpful assistant.",
        usage_out: dict | None = None,
        temperature: float = 0.0,
        messages: list[dict[str, str]] | None = None,
    ):
        headers = _build_headers()
        payload = _build_payload(
            prompt,
            system_prompt,
            stream=True,
            temperature=temperature,
            messages=messages,
        )
        client = await get_async_http_client()

        last_error: Exception | None = None
        for attempt in range(MAX_RETRIES):
            yielded_any = False
            try:
                async with client.stream("POST", get_settings().iflow_api_url, headers=headers, json=payload) as response:
                    if response.status_code != 200:
                        error_body = (await response.aread()).decode("utf-8", errors="replace")
                        if response.status_code in RETRYABLE_STATUS_CODES:
                            raise _RetryableLLMError(
                                f"LLM stream transient status {response.status_code}: {error_body[:300]}"
                            )
                        raise RuntimeError(f"LLM stream failed ({response.status_code}): {error_body}")

                    async for line in response.aiter_lines():
                        if not line.startswith("data: "):
                            continue
                        data = line[6:]
                        if data == "[DONE]":
                            return
                        try:
                            chunk = json.loads(data)
                        except json.JSONDecodeError:
                            continue
                        if usage_out is not None and isinstance(chunk.get("usage"), dict):
                            usage_out.update(chunk["usage"])
                        if "choices" in chunk and chunk["choices"]:
                            delta = chunk["choices"][0].get("delta", {})
                            content = delta.get("content")
                            if content:
                                yielded_any = True
                                yield content
                    return

            except (_RetryableLLMError, httpx.TransportError, httpx.TimeoutException) as exc:
                last_error = exc
                if yielded_any or attempt >= MAX_RETRIES - 1:
                    break
                delay = RETRY_DELAYS[attempt]
                logger.warning(
                    f"LLM stream failed before first chunk (attempt {attempt + 1}/{MAX_RETRIES}), retrying in {delay}s: {type(exc).__name__}: {exc}"
                )
                await asyncio.sleep(delay)

        raise RuntimeError(f"LLM stream failed: {type(last_error).__name__}: {last_error}")
