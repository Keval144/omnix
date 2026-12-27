import json
import logging
import time
from datetime import datetime
from typing import Any
from uuid import UUID

from config import get_settings

logger = logging.getLogger(__name__)

_redis_client: Any | None = None
_redis_init_attempted = False

# Bounded in-memory fallback cache so Excel/CSV rows, summaries, and EDA stay instant
# even when REDIS_URL is not configured (e.g. local dev or single-instance hosting).
_MEM_CACHE_MAX_ENTRIES = 128
_mem_cache: dict[str, tuple[float, str]] = {}
_mem_versions: dict[str, int] = {}


def get_redis_client() -> Any | None:
    """Return a shared async Redis client when REDIS_URL is configured, else None."""
    global _redis_client, _redis_init_attempted
    if _redis_init_attempted:
        return _redis_client

    _redis_init_attempted = True
    settings = get_settings()
    if not settings.is_redis_configured:
        return None

    try:
        import redis.asyncio as aioredis

        _redis_client = aioredis.from_url(
            settings.redis_url.strip(),
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
            retry_on_timeout=True,
        )
        logger.info("Redis client initialized for chat & session caching")
    except Exception as exc:
        logger.warning(f"Redis unavailable, falling back to Postgres/in-memory cache: {exc}")
        _redis_client = None

    return _redis_client


async def close_redis_client() -> None:
    global _redis_client, _redis_init_attempted
    if _redis_client is not None:
        try:
            await _redis_client.aclose()
        except Exception:
            pass
    _redis_client = None
    _redis_init_attempted = False


def reset_redis_client() -> None:
    """Reset cached Redis client (used by tests when changing env vars)."""
    global _redis_client, _redis_init_attempted
    _redis_client = None
    _redis_init_attempted = False


def _json_default(obj: Any) -> str:
    if isinstance(obj, UUID):
        return str(obj)
    if isinstance(obj, datetime):
        return obj.isoformat()
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")


def _session_version_key(session_id: UUID | str) -> str:
    return f"omnix:chat:session:{session_id}:ver"


def _project_version_key(project_id: UUID | str, user_id: str) -> str:
    return f"omnix:chat:project:{project_id}:user:{user_id}:ver"


def _session_messages_key(session_id: UUID | str, limit: int, version: int = 0) -> str:
    return f"omnix:chat:session:{session_id}:v{version}:msgs:{limit}"


def _project_messages_key(project_id: UUID | str, user_id: str, limit: int, version: int = 0) -> str:
    return f"omnix:chat:project:{project_id}:user:{user_id}:v{version}:msgs:{limit}"


def _session_info_key(session_id: UUID | str, user_id: str) -> str:
    return f"omnix:chat:session_info:{session_id}:{user_id}"


async def _get_cache_version(version_key: str) -> int:
    client = get_redis_client()
    if client is None:
        return _mem_versions.get(version_key, 0)
    try:
        raw = await client.get(version_key)
        return int(raw) if raw is not None else 0
    except Exception as exc:
        logger.debug(f"Redis GET version failed for {version_key}: {exc}")
        return _mem_versions.get(version_key, 0)


async def _bump_cache_version(version_key: str) -> None:
    client = get_redis_client()
    if client is None:
        _mem_versions[version_key] = _mem_versions.get(version_key, 0) + 1
        return
    try:
        await client.incr(version_key)
    except Exception as exc:
        logger.debug(f"Redis INCR failed for {version_key}: {exc}")
        _mem_versions[version_key] = _mem_versions.get(version_key, 0) + 1


async def cache_get_json(key: str) -> Any | None:
    client = get_redis_client()
    if client is None:
        entry = _mem_cache.get(key)
        if not entry:
            return None
        expires_at, raw = entry
        if time.monotonic() >= expires_at:
            _mem_cache.pop(key, None)
            return None
        return json.loads(raw)
    try:
        raw = await client.get(key)
        return json.loads(raw) if raw is not None else None
    except Exception as exc:
        logger.debug(f"Redis GET failed for {key}: {exc}")
        return None


async def cache_set_json(key: str, value: Any, ttl_seconds: int | None = None) -> None:
    ttl = max(1, ttl_seconds if ttl_seconds is not None else get_settings().chat_cache_ttl_seconds)
    try:
        payload = json.dumps(value, default=_json_default)
    except Exception as exc:
        logger.debug(f"Cache JSON serialization failed for {key}: {exc}")
        return

    client = get_redis_client()
    if client is None:
        if len(_mem_cache) >= _MEM_CACHE_MAX_ENTRIES:
            oldest_key = min(_mem_cache, key=lambda k: _mem_cache[k][0])
            _mem_cache.pop(oldest_key, None)
        _mem_cache[key] = (time.monotonic() + ttl, payload)
        return
    try:
        await client.set(key, payload, ex=ttl)
    except Exception as exc:
        logger.debug(f"Redis SET failed for {key}: {exc}")


async def cache_delete_keys(*keys: str) -> None:
    client = get_redis_client()
    if client is None or not keys:
        return
    try:
        await client.delete(*keys)
    except Exception as exc:
        logger.debug(f"Redis DELETE failed for {keys}: {exc}")


async def get_cached_session_messages(session_id: UUID | str, limit: int) -> dict | None:
    version = await _get_cache_version(_session_version_key(session_id))
    return await cache_get_json(_session_messages_key(session_id, limit, version))


async def set_cached_session_messages(session_id: UUID | str, limit: int, page_payload: dict) -> None:
    version = await _get_cache_version(_session_version_key(session_id))
    await cache_set_json(_session_messages_key(session_id, limit, version), page_payload)


async def get_cached_project_messages(project_id: UUID | str, user_id: str, limit: int) -> dict | None:
    version = await _get_cache_version(_project_version_key(project_id, user_id))
    return await cache_get_json(_project_messages_key(project_id, user_id, limit, version))


async def set_cached_project_messages(
    project_id: UUID | str, user_id: str, limit: int, page_payload: dict
) -> None:
    version = await _get_cache_version(_project_version_key(project_id, user_id))
    await cache_set_json(_project_messages_key(project_id, user_id, limit, version), page_payload)


async def invalidate_chat_cache(
    session_id: UUID | str | None = None,
    project_id: UUID | str | None = None,
    user_id: str | None = None,
) -> None:
    """O(1) version-key invalidation for hot message & session-info caches across all page sizes."""
    if session_id:
        await _bump_cache_version(_session_version_key(session_id))
        if user_id:
            await cache_delete_keys(_session_info_key(session_id, user_id))
    if project_id and user_id:
        await _bump_cache_version(_project_version_key(project_id, user_id))


# --- Dataset / Spreadsheet Redis caching (O(1) version-key invalidation) ---


def _dataset_version_key(project_id: UUID | str) -> str:
    return f"omnix:dataset:{project_id}:ver"


def _dataset_rows_key(project_id: UUID | str, version: int, query_key: str) -> str:
    return f"omnix:dataset:{project_id}:v{version}:rows:{query_key}"


def _dataset_summary_key(project_id: UUID | str, version: int) -> str:
    return f"omnix:dataset:{project_id}:v{version}:summary"


async def get_cached_dataset_rows(project_id: UUID | str, query_key: str) -> dict | None:
    version = await _get_cache_version(_dataset_version_key(project_id))
    return await cache_get_json(_dataset_rows_key(project_id, version, query_key))


async def set_cached_dataset_rows(
    project_id: UUID | str,
    query_key: str,
    payload: dict,
    ttl_seconds: int = 600,
) -> None:
    version = await _get_cache_version(_dataset_version_key(project_id))
    await cache_set_json(
        _dataset_rows_key(project_id, version, query_key),
        payload,
        ttl_seconds=ttl_seconds,
    )


async def get_cached_dataset_summary(project_id: UUID | str) -> dict | None:
    version = await _get_cache_version(_dataset_version_key(project_id))
    return await cache_get_json(_dataset_summary_key(project_id, version))


async def set_cached_dataset_summary(
    project_id: UUID | str,
    payload: dict,
    ttl_seconds: int = 300,
) -> None:
    version = await _get_cache_version(_dataset_version_key(project_id))
    await cache_set_json(
        _dataset_summary_key(project_id, version),
        payload,
        ttl_seconds=ttl_seconds,
    )


def _dataset_eda_key(project_id: UUID | str, version: int, variant: str) -> str:
    return f"omnix:dataset:{project_id}:v{version}:eda:{variant}"


async def get_cached_dataset_eda(project_id: UUID | str, variant: str = "default") -> dict | None:
    version = await _get_cache_version(_dataset_version_key(project_id))
    return await cache_get_json(_dataset_eda_key(project_id, version, variant))


async def set_cached_dataset_eda(
    project_id: UUID | str,
    payload: dict,
    variant: str = "default",
    ttl_seconds: int = 300,
) -> None:
    version = await _get_cache_version(_dataset_version_key(project_id))
    await cache_set_json(
        _dataset_eda_key(project_id, version, variant),
        payload,
        ttl_seconds=ttl_seconds,
    )


async def invalidate_dataset_cache(project_id: UUID | str | None) -> None:
    """Bump dataset cache version so all cached spreadsheet pages and summaries expire immediately."""
    if project_id:
        await _bump_cache_version(_dataset_version_key(project_id))
