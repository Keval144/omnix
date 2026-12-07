from datetime import datetime, timedelta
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
from utils.session_cache import AsyncSafeCache

settings = get_settings()

DEV_USER_ID = "omnix-dev-user"
DEV_USER_NAME = "Omnix Dev User"
DEV_USER_EMAIL = "dev@omnix.local"

security = HTTPBearer()

_jwks_cache: dict | None = None
_jwks_cache_time: datetime | None = None
JWKS_CACHE_TTL = timedelta(hours=1)
_verified_users_cache = AsyncSafeCache(ttl=300, max_size=2000)


class AuthenticatedUser(BaseModel):
    user_id: str
    claims: dict[str, Any]


async def _get_jwks() -> dict:
    global _jwks_cache, _jwks_cache_time

    if _jwks_cache and _jwks_cache_time and datetime.now() - _jwks_cache_time < JWKS_CACHE_TTL:
        return _jwks_cache

    if not settings.better_auth_jwks_url:
        return {}

    client = await get_async_http_client()
    response = await client.get(settings.better_auth_jwks_url, timeout=10.0)
    response.raise_for_status()
    _jwks_cache = response.json()
    _jwks_cache_time = datetime.now()
    return _jwks_cache


def clear_jwks_cache() -> None:
    global _jwks_cache, _jwks_cache_time
    _jwks_cache = None
    _jwks_cache_time = None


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

    key = None
    algorithm = None
    for jwk in jwks.get("keys", []):
        if jwk.get("kid") == kid:
            kty = jwk.get("kty")
            if kty == "RSA":
                key = jwt.algorithms.RSAAlgorithm.from_jwk(jwk)
                algorithm = "RS256"
            elif kty == "OKP":
                key = jwt.algorithms.OKPAlgorithm.from_jwk(jwk)
                algorithm = "EdDSA"
            break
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

    existing_user_id = await session.scalar(
        text('SELECT id FROM "user" WHERE id = :user_id'),
        {"user_id": user_id},
    )
    if existing_user_id:
        await _verified_users_cache.set(user_id, True)
        return str(existing_user_id)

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
            "email": email or DEV_USER_EMAIL,
        },
    )
    await session.commit()
    await _verified_users_cache.set(user_id, True)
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
