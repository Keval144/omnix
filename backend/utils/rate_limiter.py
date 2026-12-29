import asyncio
import logging
import time
from typing import Callable

from fastapi import Depends, HTTPException, Request, status

from utils.auth import AuthenticatedUser, get_current_user
from utils.chat_cache import get_redis_client

logger = logging.getLogger(__name__)


class TokenBucketRateLimiter:
    def __init__(self, rate: int = 60, per: int = 60, max_buckets: int = 10000):
        self.rate = rate
        self.per = per
        self.max_buckets = max_buckets
        self.buckets: dict[str, tuple[float, float]] = {}
        self._lock = asyncio.Lock()

    async def _refill(self, key: str) -> tuple[float, float]:
        now = time.monotonic()
        tokens, last_refill = self.buckets.get(key, (float(self.rate), now))

        elapsed = now - last_refill
        refill_amount = elapsed * (self.rate / self.per)
        tokens = min(float(self.rate), tokens + refill_amount)

        self.buckets[key] = (tokens, now)
        return tokens, now

    async def acquire(self, key: str, cost: int = 1) -> bool:
        async with self._lock:
            if key not in self.buckets and len(self.buckets) >= self.max_buckets:
                self.cleanup()
                if len(self.buckets) >= self.max_buckets:
                    oldest_key = min(self.buckets.keys(), key=lambda k: self.buckets[k][1])
                    del self.buckets[oldest_key]

            tokens, _ = await self._refill(key)
            if tokens >= cost:
                tokens -= cost
                self.buckets[key] = (tokens, time.monotonic())
                return True
            return False

    def cleanup(self) -> None:
        now = time.monotonic()
        cutoff = now - self.per * 2
        self.buckets = {
            k: v for k, v in self.buckets.items() if v[1] > cutoff
        }


_rate_limiters: dict[str, TokenBucketRateLimiter] = {}


def get_rate_limiter(name: str = "default", rate: int = 60, per: int = 60) -> TokenBucketRateLimiter:
    if name not in _rate_limiters:
        _rate_limiters[name] = TokenBucketRateLimiter(rate, per)
    return _rate_limiters[name]


_RATE_LIMIT_LUA = """
local current = redis.call('INCRBY', KEYS[1], tonumber(ARGV[1]))
if current == tonumber(ARGV[1]) then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
end
return current
"""


async def check_rate_limit(name: str, key: str, rate: int, per: int, cost: int = 1) -> bool:
    """Check rate limit using Redis when available (1 atomic RTT), falling back to in-memory token bucket."""
    redis_client = get_redis_client()
    if redis_client is not None:
        window = max(1, int(time.time() // per))
        redis_key = f"omnix:rl:{name}:{key}:{window}"
        try:
            if hasattr(redis_client, "eval"):
                current = await redis_client.eval(_RATE_LIMIT_LUA, 1, redis_key, cost, per)
            else:
                current = await redis_client.incrby(redis_key, cost)
                if current == cost:
                    await redis_client.expire(redis_key, per)
            return int(current) <= rate
        except Exception as exc:
            logger.debug(f"Redis rate limiter failed for {redis_key}, falling back to memory: {exc}")

    limiter = get_rate_limiter(name=name, rate=rate, per=per)
    return await limiter.acquire(key, cost)


def _retry_after_seconds(per: int) -> int:
    safe_per = max(1, int(per))
    elapsed = int(time.time()) % safe_per
    return max(1, safe_per - elapsed)


def rate_limit_dependency(name: str, rate: int = 60, per: int = 60):
    """FastAPI dependency that throttles requests per authenticated user_id."""

    async def _dependency(
        current_user: AuthenticatedUser = Depends(get_current_user),
    ) -> None:
        if not await check_rate_limit(name, current_user.user_id, rate=rate, per=per, cost=1):
            retry_after = _retry_after_seconds(per)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded. Please try again in {retry_after}s.",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency


def rate_limit(rate: int = 60, per: int = 60, key_func: Callable[[Request], str] | None = None):
    name = f"rate_{rate}_{per}"

    async def middleware(request: Request, call_next):
        if key_func:
            key = key_func(request)
        else:
            key = request.client.host if request.client else "unknown"

        if not await check_rate_limit(name, key, rate=rate, per=per, cost=1):
            retry_after = _retry_after_seconds(per)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded. Please try again in {retry_after}s.",
                headers={"Retry-After": str(retry_after)},
            )

        return await call_next(request)

    return middleware
