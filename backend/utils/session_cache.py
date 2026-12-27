import asyncio
import time
from dataclasses import dataclass
from typing import Any


from utils.chat_cache import cache_delete_keys, cache_get_json, cache_set_json, close_redis_client


SESSION_INFO_CACHE_TTL = 300
SESSION_INFO_L1_TTL = 15


@dataclass
class CacheEntry:
    value: Any
    timestamp: float


class AsyncSafeCache:
    """Bounded, TTL-enforced async-safe in-memory cache with periodic cleanup."""

    def __init__(self, ttl: int = 300, max_size: int = 1000):
        self._cache: dict[str, CacheEntry] = {}
        self._lock = asyncio.Lock()
        self._ttl = ttl
        self._max_size = max_size
        self._cleanup_task: asyncio.Task | None = None

    async def get(self, key: str) -> Any | None:
        async with self._lock:
            entry = self._cache.get(key)
            if entry is None:
                return None

            if time.monotonic() - entry.timestamp > self._ttl:
                del self._cache[key]
                return None

            return entry.value

    async def set(self, key: str, value: Any) -> None:
        async with self._lock:
            if key not in self._cache and len(self._cache) >= self._max_size:
                await self._evict_oldest()

            self._cache[key] = CacheEntry(value=value, timestamp=time.monotonic())

    async def delete(self, key: str) -> None:
        async with self._lock:
            self._cache.pop(key, None)

    async def _evict_oldest(self) -> None:
        if not self._cache:
            return
        oldest_key = min(self._cache.keys(), key=lambda k: self._cache[k].timestamp)
        del self._cache[oldest_key]

    async def cleanup_expired(self) -> None:
        async with self._lock:
            now = time.monotonic()
            expired_keys = [
                k for k, v in self._cache.items()
                if now - v.timestamp > self._ttl
            ]
            for key in expired_keys:
                del self._cache[key]

    async def start_cleanup_task(self) -> None:
        if self._cleanup_task and not self._cleanup_task.done():
            return

        async def cleanup_loop():
            while True:
                await asyncio.sleep(max(1, self._ttl // 2))
                await self.cleanup_expired()

        self._cleanup_task = asyncio.create_task(cleanup_loop())

    async def stop_cleanup_task(self) -> None:
        if self._cleanup_task:
            self._cleanup_task.cancel()
            try:
                await self._cleanup_task
            except asyncio.CancelledError:
                pass
            self._cleanup_task = None


session_info_cache = AsyncSafeCache(ttl=SESSION_INFO_L1_TTL, max_size=1000)


async def get_session_info_cached(cache_key: str) -> dict | None:
    local_val = await session_info_cache.get(cache_key)
    if local_val is not None:
        return local_val
    redis_val = await cache_get_json(f"omnix:chat:session_info:{cache_key}")
    if redis_val is not None:
        await session_info_cache.set(cache_key, redis_val)
        return redis_val
    return None


async def set_session_info_cached(cache_key: str, value: Any) -> None:
    payload = value.model_dump(mode="json") if hasattr(value, "model_dump") else value
    await session_info_cache.set(cache_key, value)
    await cache_set_json(f"omnix:chat:session_info:{cache_key}", payload, ttl_seconds=SESSION_INFO_CACHE_TTL)


async def delete_session_info_cached(cache_key: str) -> None:
    await session_info_cache.delete(cache_key)
    await cache_delete_keys(f"omnix:chat:session_info:{cache_key}")


async def init_session_cache():
    await session_info_cache.start_cleanup_task()


async def shutdown_session_cache():
    await session_info_cache.stop_cleanup_task()
    await close_redis_client()
