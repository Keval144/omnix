import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from config import get_settings
from db.session import get_db_session
from llm.iflow_client import get_async_http_client
from utils.chat_cache import get_redis_client
from utils.session_cache import AsyncSafeCache

settings = get_settings()

DEV_USER_ID = "omnix-dev-user"
DEV_USER_NAME = "Omnix Dev User"
DEV_USER_EMAIL = "dev@omnix.local"

security = HTTPBearer()

_jwks_cache: dict | None = None
_jwks_cache_time: datetime | None = None
_parsed_jwk_cache: dict[str, tuple[Any, str]] = {}
_jwks_lock = asyncio.Lock()
JWKS_CACHE_TTL = timedelta(hours=1)
JWKS_MIN_REFRESH_INTERVAL = timedelta(seconds=60)
# Short TTL so admin bans take effect on FastAPI within seconds.
_verified_users_cache = AsyncSafeCache(ttl=30, max_size=2000)
USER_OK_REDIS_TTL_SECONDS = 30


class AuthenticatedUser(BaseModel):
    user_id: str
    claims: dict[str, Any]


def _is_jwks_cache_fresh() -> bool:
    return bool(
        _jwks_cache
        and _jwks_cache_time
        and datetime.now() - _jwks_cache_time < JWKS_CACHE_TTL
    )


async def _get_jwks(force_refresh: bool = False) -> dict:
    global _jwks_cache, _jwks_cache_time

    if not force_refresh and _is_jwks_cache_fresh():
        return _jwks_cache  # type: ignore[return-value]

    jwks_url = settings.resolved_jwks_url
    if not jwks_url:
        return {}

    async with _jwks_lock:
        if not force_refresh and _is_jwks_cache_fresh():
            return _jwks_cache  # type: ignore[return-value]
        if (
            force_refresh
            and _jwks_cache
            and _jwks_cache_time
            and datetime.now() - _jwks_cache_time < JWKS_MIN_REFRESH_INTERVAL
        ):
            return _jwks_cache

        client = await get_async_http_client()
        response = await client.get(jwks_url, timeout=10.0)
        response.raise_for_status()
        _jwks_cache = response.json()
        _jwks_cache_time = datetime.now()
        _parsed_jwk_cache.clear()
        return _jwks_cache


def clear_jwks_cache() -> None:
    global _jwks_cache, _jwks_cache_time
    _jwks_cache = None
    _jwks_cache_time = None
    _parsed_jwk_cache.clear()


def _find_jwk_for_kid(jwks: dict, kid: str) -> tuple[Any, str | None]:
    cached = _parsed_jwk_cache.get(kid)
    if cached is not None:
        return cached
    for jwk in jwks.get("keys", []):
        if jwk.get("kid") == kid:
            kty = jwk.get("kty")
            if kty == "RSA":
                parsed = (jwt.algorithms.RSAAlgorithm.from_jwk(jwk), "RS256")
                _parsed_jwk_cache[kid] = parsed
                return parsed
            if kty == "OKP":
                parsed = (jwt.algorithms.OKPAlgorithm.from_jwk(jwk), "EdDSA")
                _parsed_jwk_cache[kid] = parsed
                return parsed
            return None, None
    return None, None


async def _validate_token(token: str) -> dict[str, Any]:
    jwks = await _get_jwks()
    if not jwks:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="JWKS not configured")

    try:
        header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc

    kid = header.get("kid")
    if not kid:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    key, algorithm = _find_jwk_for_kid(jwks, kid)
    if not key or not algorithm:
        # Unknown kid may indicate key rotation; refresh JWKS once (guarded by lock + min interval).
        jwks = await _get_jwks(force_refresh=True)
        key, algorithm = _find_jwk_for_kid(jwks, kid)
    if not key or not algorithm:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unsupported key type")

    try:
        payload = jwt.decode(
            token,
            key,
            algorithms=[algorithm],
            audience=settings.resolved_jwt_audience,
            issuer=settings.resolved_jwt_issuer,
        )
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc


async def _ensure_user(session: AsyncSession, user_id: str, email: str | None = None, name: str | None = None) -> str:
    if await _verified_users_cache.get(user_id):
        return user_id

    redis_client = get_redis_client()
    redis_key = f"omnix:user_ok:{user_id}"
    if redis_client is not None:
        try:
            if await redis_client.get(redis_key):
                await _verified_users_cache.set(user_id, True)
                return user_id
        except Exception:
            pass

    row = (
        await session.execute(
            text('SELECT id, banned, ban_expires FROM "user" WHERE id = :user_id'),
            {"user_id": user_id},
        )
    ).mappings().first()
    if row:
        is_banned = bool(row.get("banned"))
        ban_expires = row.get("ban_expires")
        if is_banned:
            if ban_expires is None:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Your account has been suspended.",
                )
            exp = ban_expires
            if isinstance(exp, str):
                try:
                    exp = datetime.fromisoformat(exp.replace("Z", "+00:00"))
                except ValueError:
                    exp = None
            if exp is None:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Your account has been suspended.",
                )
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp > datetime.now(timezone.utc):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Your account has been suspended.",
                )
        await _verified_users_cache.set(user_id, True)
        if redis_client is not None:
            try:
                await redis_client.set(redis_key, "1", ex=USER_OK_REDIS_TTL_SECONDS)
            except Exception:
                pass
        return str(row["id"])

    await session.execute(
        text(
            """
            INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
            VALUES (:user_id, :name, :email, false, NOW(), NOW())
            ON CONFLICT (id) DO NOTHING
            """
        ),
        {
            "user_id": user_id,
            "name": name or DEV_USER_NAME,
            "email": email or f"{user_id}@omnix.local",
        },
    )
    await session.commit()
    await _verified_users_cache.set(user_id, True)
    if redis_client is not None:
        try:
            await redis_client.set(redis_key, "1", ex=USER_OK_REDIS_TTL_SECONDS)
        except Exception:
            pass
    return user_id


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    session: AsyncSession = Depends(get_db_session),
) -> AuthenticatedUser:
    token = credentials.credentials
    claims = await _validate_token(token)
    user_id = claims.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token: missing subject")
    await _ensure_user(session, user_id, claims.get("email"), claims.get("name"))
    return AuthenticatedUser(user_id=str(user_id), claims=claims)
