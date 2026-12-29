import asyncio
from collections import OrderedDict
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
# Short circuit-breaker cooldown so a Redis blip fails over instantly to L1/Postgres
# instead of stalling every request on socket_timeout=2s.
_redis_cooldown_until: float = 0.0
_REDIS_COOLDOWN_SECONDS = 10.0

# Bounded LRU in-memory fallback cache so Excel/CSV rows, summaries, and EDA stay instant
# even when REDIS_URL is not configured (e.g. local dev or single-instance hosting).
_MEM_CACHE_MAX_ENTRIES = 128
_mem_cache: OrderedDict[str, tuple[float, str]] = OrderedDict()
_mem_versions: dict[str, int] = {}

def _trip_redis_cooldown(exc: Exception) -> None:
    global _redis_cooldown_until
    _redis_cooldown_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
    logger.debug(f"Redis tripped cooldown ({_REDIS_COOLDOWN_SECONDS}s): {exc}")

# Atomic single-RTT Lua scripts for versioned cache reads/writes on remote Redis (e.g. Upstash).
_GET_VERSIONED_LUA = """
local ver = redis.call('GET', KEYS[1]) or '0'
local data_key = ARGV[1] .. ':v' .. ver .. ':' .. ARGV[2]
return redis.call('GET', data_key)
"""

_SET_VERSIONED_LUA = """
local ver = redis.call('GET', KEYS[1]) or '0'
local data_key = ARGV[1] .. ':v' .. ver .. ':' .. ARGV[2]
return redis.call('SET', data_key, ARGV[3], 'EX', tonumber(ARGV[4]))
"""


def get_redis_client() -> Any | None:
    """Return a shared async Redis client when REDIS_URL is configured and healthy, else None."""
    global _redis_client, _redis_init_attempted
    if _redis_cooldown_until and time.monotonic() < _redis_cooldown_until:
        return None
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
        _trip_redis_cooldown(exc)
        return _mem_versions.get(version_key, 0)


async def _bump_cache_version(version_key: str) -> None:
    client = get_redis_client()
    if client is None:
        _mem_versions[version_key] = _mem_versions.get(version_key, 0) + 1
        return
    try:
        await client.incr(version_key)
    except Exception as exc:
        _trip_redis_cooldown(exc)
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
        _mem_cache.move_to_end(key)
        return json.loads(raw)
    try:
        raw = await client.get(key)
        return json.loads(raw) if raw is not None else None
    except Exception as exc:
        _trip_redis_cooldown(exc)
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
        if key in _mem_cache:
            _mem_cache.move_to_end(key)
        elif len(_mem_cache) >= _MEM_CACHE_MAX_ENTRIES:
            _mem_cache.popitem(last=False)
        _mem_cache[key] = (time.monotonic() + ttl, payload)
        return
    try:
        await client.set(key, payload, ex=ttl)
    except Exception as exc:
        _trip_redis_cooldown(exc)


async def cache_delete_keys(*keys: str) -> None:
    if not keys:
        return
    client = get_redis_client()
    if client is None:
        for k in keys:
            _mem_cache.pop(k, None)
        return
    try:
        await client.delete(*keys)
    except Exception as exc:
        logger.debug(f"Redis DELETE failed for {keys}: {exc}")


async def _cache_get_versioned_json(version_key: str, base_prefix: str, suffix: str) -> Any | None:
    """Fetch a version-scoped JSON entry in 1 atomic Redis RTT via Lua (fallback: 2 calls / RAM)."""
    client = get_redis_client()
    if client is None:
        ver = _mem_versions.get(version_key, 0)
        return await cache_get_json(f"{base_prefix}:v{ver}:{suffix}")

    if hasattr(client, "eval"):
        try:
            raw = await client.eval(_GET_VERSIONED_LUA, 1, version_key, base_prefix, suffix)
            return json.loads(raw) if raw is not None else None
        except Exception as exc:
            logger.debug(f"Redis Lua GET failed for {base_prefix}:{suffix}, falling back: {exc}")

    version = await _get_cache_version(version_key)
    return await cache_get_json(f"{base_prefix}:v{version}:{suffix}")


async def _cache_set_versioned_json(
    version_key: str,
    base_prefix: str,
    suffix: str,
    value: Any,
    ttl_seconds: int | None = None,
) -> None:
    """Store a version-scoped JSON entry in 1 atomic Redis RTT via Lua (fallback: 2 calls / RAM)."""
    ttl = max(1, ttl_seconds if ttl_seconds is not None else get_settings().chat_cache_ttl_seconds)
    try:
        payload = json.dumps(value, default=_json_default)
    except Exception as exc:
        logger.debug(f"Cache JSON serialization failed for {base_prefix}:{suffix}: {exc}")
        return

    client = get_redis_client()
    if client is None:
        ver = _mem_versions.get(version_key, 0)
        full_key = f"{base_prefix}:v{ver}:{suffix}"
        if full_key in _mem_cache:
            _mem_cache.move_to_end(full_key)
        elif len(_mem_cache) >= _MEM_CACHE_MAX_ENTRIES:
            _mem_cache.popitem(last=False)
        _mem_cache[full_key] = (time.monotonic() + ttl, payload)
        return

    if hasattr(client, "eval"):
        try:
            await client.eval(_SET_VERSIONED_LUA, 1, version_key, base_prefix, suffix, payload, ttl)
            return
        except Exception as exc:
            logger.debug(f"Redis Lua SET failed for {base_prefix}:{suffix}, falling back: {exc}")

    version = await _get_cache_version(version_key)
    try:
        await client.set(f"{base_prefix}:v{version}:{suffix}", payload, ex=ttl)
    except Exception as exc:
        logger.debug(f"Redis SET failed for {base_prefix}:v{version}:{suffix}: {exc}")


async def get_cached_session_messages(session_id: UUID | str, limit: int) -> dict | None:
    return await _cache_get_versioned_json(
        _session_version_key(session_id),
        f"omnix:chat:session:{session_id}",
        f"msgs:{limit}",
    )


async def set_cached_session_messages(session_id: UUID | str, limit: int, page_payload: dict) -> None:
    await _cache_set_versioned_json(
        _session_version_key(session_id),
        f"omnix:chat:session:{session_id}",
        f"msgs:{limit}",
        page_payload,
    )


async def get_cached_project_messages(project_id: UUID | str, user_id: str, limit: int) -> dict | None:
    return await _cache_get_versioned_json(
        _project_version_key(project_id, user_id),
        f"omnix:chat:project:{project_id}:user:{user_id}",
        f"msgs:{limit}",
    )


async def set_cached_project_messages(
    project_id: UUID | str, user_id: str, limit: int, page_payload: dict
) -> None:
    await _cache_set_versioned_json(
        _project_version_key(project_id, user_id),
        f"omnix:chat:project:{project_id}:user:{user_id}",
        f"msgs:{limit}",
        page_payload,
    )


async def invalidate_chat_cache(
    session_id: UUID | str | None = None,
    project_id: UUID | str | None = None,
    user_id: str | None = None,
) -> None:
    """O(1) version-key invalidation for hot message & session-info caches in 1 pipelined RTT."""
    client = get_redis_client()
    if client is not None and hasattr(client, "pipeline"):
        try:
            pipe = client.pipeline(transaction=False)
            has_ops = False
            if session_id:
                pipe.incr(_session_version_key(session_id))
                has_ops = True
                if user_id:
                    pipe.delete(_session_info_key(session_id, user_id))
            if project_id and user_id:
                pipe.incr(_project_version_key(project_id, user_id))
                has_ops = True
            if has_ops:
                await pipe.execute()
                return
        except Exception as exc:
            logger.debug(f"Redis pipeline invalidate failed, falling back: {exc}")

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
    return await _cache_get_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        f"rows:{query_key}",
    )


async def set_cached_dataset_rows(
    project_id: UUID | str,
    query_key: str,
    payload: dict,
    ttl_seconds: int = 600,
) -> None:
    await _cache_set_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        f"rows:{query_key}",
        payload,
        ttl_seconds=ttl_seconds,
    )


async def get_cached_dataset_summary(project_id: UUID | str) -> dict | None:
    return await _cache_get_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        "summary",
    )


async def set_cached_dataset_summary(
    project_id: UUID | str,
    payload: dict,
    ttl_seconds: int = 300,
) -> None:
    await _cache_set_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        "summary",
        payload,
        ttl_seconds=ttl_seconds,
    )


def _dataset_eda_key(project_id: UUID | str, version: int, variant: str) -> str:
    return f"omnix:dataset:{project_id}:v{version}:eda:{variant}"


async def get_cached_dataset_eda(project_id: UUID | str, variant: str = "default") -> dict | None:
    return await _cache_get_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        f"eda:{variant}",
    )


async def set_cached_dataset_eda(
    project_id: UUID | str,
    payload: dict,
    variant: str = "default",
    ttl_seconds: int = 300,
) -> None:
    await _cache_set_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        f"eda:{variant}",
        payload,
        ttl_seconds=ttl_seconds,
    )


async def invalidate_dataset_cache(project_id: UUID | str | None) -> None:
    """Bump dataset cache version so all cached spreadsheet pages and summaries expire immediately."""
    if project_id:
        await _bump_cache_version(_dataset_version_key(project_id))


async def get_cached_dataset_cleaning_audit(project_id: UUID | str) -> dict | None:
    return await _cache_get_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        "cleaning_audit",
    )


async def set_cached_dataset_cleaning_audit(
    project_id: UUID | str,
    payload: dict,
    ttl_seconds: int = 300,
) -> None:
    await _cache_set_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        "cleaning_audit",
        payload,
        ttl_seconds=ttl_seconds,
    )


async def get_cached_dataset_assets(project_id: UUID | str, query_key: str) -> dict | None:
    return await _cache_get_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        f"assets:{query_key}",
    )


async def set_cached_dataset_assets(
    project_id: UUID | str,
    query_key: str,
    payload: dict,
    ttl_seconds: int = 300,
) -> None:
    await _cache_set_versioned_json(
        _dataset_version_key(project_id),
        f"omnix:dataset:{project_id}",
        f"assets:{query_key}",
        payload,
        ttl_seconds=ttl_seconds,
    )


# --- Project & Notebook Redis caching (O(1) version-key invalidation) ---


def _user_projects_version_key(user_id: str) -> str:
    return f"omnix:projects:user:{user_id}:ver"


def _project_notebooks_version_key(project_id: UUID | str) -> str:
    return f"omnix:notebooks:project:{project_id}:ver"


def shared_project_cache_key(share_token: str) -> str:
    return f"omnix:shared_project:{share_token}"


def notebook_detail_cache_key(notebook_id: UUID | str) -> str:
    return f"omnix:notebook:{notebook_id}:content"


async def get_cached_user_projects(user_id: str) -> list[dict] | None:
    return await _cache_get_versioned_json(
        _user_projects_version_key(user_id),
        f"omnix:projects:user:{user_id}",
        "list",
    )


async def set_cached_user_projects(user_id: str, payload: list[dict], ttl_seconds: int = 120) -> None:
    await _cache_set_versioned_json(
        _user_projects_version_key(user_id),
        f"omnix:projects:user:{user_id}",
        "list",
        payload,
        ttl_seconds=ttl_seconds,
    )


async def get_cached_user_project(user_id: str, project_id: UUID | str) -> dict | None:
    return await _cache_get_versioned_json(
        _user_projects_version_key(user_id),
        f"omnix:projects:user:{user_id}",
        f"item:{project_id}",
    )


async def set_cached_user_project(
    user_id: str, project_id: UUID | str, payload: dict, ttl_seconds: int = 120
) -> None:
    await _cache_set_versioned_json(
        _user_projects_version_key(user_id),
        f"omnix:projects:user:{user_id}",
        f"item:{project_id}",
        payload,
        ttl_seconds=ttl_seconds,
    )


async def invalidate_user_projects_cache(user_id: str | None) -> None:
    if user_id:
        await _bump_cache_version(_user_projects_version_key(user_id))


async def get_cached_project_notebooks(project_id: UUID | str) -> list[dict] | None:
    return await _cache_get_versioned_json(
        _project_notebooks_version_key(project_id),
        f"omnix:notebooks:project:{project_id}",
        "list",
    )


async def set_cached_project_notebooks(
    project_id: UUID | str, payload: list[dict], ttl_seconds: int = 300
) -> None:
    await _cache_set_versioned_json(
        _project_notebooks_version_key(project_id),
        f"omnix:notebooks:project:{project_id}",
        "list",
        payload,
        ttl_seconds=ttl_seconds,
    )


async def invalidate_project_notebooks_cache(project_id: UUID | str | None) -> None:
    if project_id:
        await _bump_cache_version(_project_notebooks_version_key(project_id))


async def invalidate_shared_project_cache(share_token: str | None, *, revoked: bool = False) -> None:
    if not share_token:
        return
    if revoked:
        await cache_set_json(shared_project_cache_key(share_token), {"revoked": True}, ttl_seconds=60)
    else:
        await cache_delete_keys(shared_project_cache_key(share_token))


_inflight_locks: dict[str, asyncio.Lock] = {}


async def run_singleflight(key: str, compute):
    """Coalesce concurrent in-process computations for the same expensive cache key."""
    lock = _inflight_locks.get(key)
    if lock is None:
        if len(_inflight_locks) > 512:
            # Prune unlocked entries so the map stays bounded under high cardinality.
            for k in list(_inflight_locks.keys()):
                if not _inflight_locks[k].locked():
                    _inflight_locks.pop(k, None)
        lock = asyncio.Lock()
        _inflight_locks[key] = lock

    async with lock:
        return await compute()

