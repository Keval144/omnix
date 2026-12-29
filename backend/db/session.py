from collections.abc import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from config import get_settings
from constants import DB_MAX_OVERFLOW, DB_POOL_RECYCLE, DB_POOL_SIZE, DB_POOL_TIMEOUT


_LOCAL_DB_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres", "db", "host.docker.internal"}


def _build_async_database_url(database_url: str) -> tuple[str, bool | None]:
    if not database_url.startswith("postgresql"):
        return database_url, None

    if database_url.startswith("postgresql://"):
        database_url = database_url.replace("postgresql://", "postgresql+asyncpg://", 1)
    elif database_url.startswith("postgresql+psycopg://"):
        database_url = database_url.replace("postgresql+psycopg://", "postgresql+asyncpg://", 1)

    parts = urlsplit(database_url)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))

    sslmode = (query.pop("sslmode", "") or "").strip().lower()
    query.pop("uselibpqcompat", None)
    query.pop("channel_binding", None)

    ssl_setting: bool | None
    if sslmode in {"disable", "allow"}:
        ssl_setting = False
    elif sslmode in {"require", "verify-ca", "verify-full", "prefer"}:
        ssl_setting = True
    else:
        hostname = (parts.hostname or "").lower()
        ssl_setting = False if hostname in _LOCAL_DB_HOSTS else True

    clean_url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
    return clean_url, ssl_setting


settings = get_settings()


def _create_configured_engine(raw_url: str):
    clean_url, ssl_setting = _build_async_database_url(raw_url)
    if clean_url.startswith("postgresql+asyncpg"):
        connect_args: dict = {"statement_cache_size": 0}
        if ssl_setting is not None:
            connect_args["ssl"] = ssl_setting
        return create_async_engine(
            clean_url,
            pool_pre_ping=True,
            pool_size=max(1, settings.db_pool_size or DB_POOL_SIZE),
            max_overflow=max(0, settings.db_max_overflow if settings.db_max_overflow is not None else DB_MAX_OVERFLOW),
            pool_timeout=max(1, settings.db_pool_timeout or DB_POOL_TIMEOUT),
            pool_recycle=DB_POOL_RECYCLE,
            connect_args=connect_args,
        )
    return create_async_engine(clean_url, pool_pre_ping=True)


engine = _create_configured_engine(settings.database_url)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

# Optional read-replica engine (falls back cleanly to primary when DATABASE_READ_URL is unset).
read_engine = (
    _create_configured_engine(settings.database_read_url.strip())
    if settings.database_read_url and settings.database_read_url.strip()
    else engine
)
ReadSessionLocal = (
    async_sessionmaker(read_engine, expire_on_commit=False, class_=AsyncSession)
    if read_engine is not engine
    else SessionLocal
)


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    async with SessionLocal() as session:
        yield session


if read_engine is engine:
    get_read_db_session = get_db_session
else:
    async def get_read_db_session() -> AsyncGenerator[AsyncSession, None]:
        async with ReadSessionLocal() as session:
            yield session
