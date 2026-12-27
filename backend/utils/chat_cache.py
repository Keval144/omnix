import json
import logging
from datetime import datetime
from typing import Any
from uuid import UUID

from config import get_settings

logger = logging.getLogger(__name__)

_redis_client: Any | None = None
_redis_init_attempted = False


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


def _session_messages_key(session_id: UUID | str, limit: int) -> str:
    return f"omnix:chat:session:{session_id}:msgs:{limit}"


def _project_messages_key(project_id: UUID | str, user_id: str, limit: int) -> str:
    return f"omnix:chat:project:{project_id}:user:{user_id}:msgs:{limit}"


def _session_info_key(session_id: UUID | str, user_id: str) -> str:
    return f"omnix:chat:session_info:{session_id}:{user_id}"


async def cache_get_json(key: str) -> Any | None:
    client = get_redis_client()
    if client is None:
        return None
    try:
        raw = await client.get(key)
        return json.loads(raw) if raw is not None else None
    except Exception as exc:
        logger.debug(f"Redis GET failed for {key}: {exc}")
        return None


async def cache_set_json(key: str, value: Any, ttl_seconds: int | None = None) -> None:
    client = get_redis_client()
    if client is None:
        return
    ttl = ttl_seconds if ttl_seconds is not None else get_settings().chat_cache_ttl_seconds
    try:
        payload = json.dumps(value, default=_json_default)
        await client.set(key, payload, ex=max(1, ttl))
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
    return await cache_get_json(_session_messages_key(session_id, limit))


async def set_cached_session_messages(session_id: UUID | str, limit: int, page_payload: dict) -> None:
    await cache_set_json(_session_messages_key(session_id, limit), page_payload)


async def get_cached_project_messages(project_id: UUID | str, user_id: str, limit: int) -> dict | None:
    return await cache_get_json(_project_messages_key(project_id, user_id, limit))


async def set_cached_project_messages(
    project_id: UUID | str, user_id: str, limit: int, page_payload: dict
) -> None:
    await cache_set_json(_project_messages_key(project_id, user_id, limit), page_payload)


async def invalidate_chat_cache(
    session_id: UUID | str | None = None,
    project_id: UUID | str | None = None,
    user_id: str | None = None,
) -> None:
    """Best-effort invalidation of hot message & session-info caches for common page sizes."""
    keys: list[str] = []
    common_limits = (10, 20, 50, 100)
    if session_id:
        for limit in common_limits:
            keys.append(_session_messages_key(session_id, limit))
        if user_id:
            keys.append(_session_info_key(session_id, user_id))
    if project_id and user_id:
        for limit in common_limits:
            keys.append(_project_messages_key(project_id, user_id, limit))
    await cache_delete_keys(*keys)
