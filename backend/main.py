import asyncio
import json
import logging
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text, update

from config import BASE_DIR, get_settings
from db.session import SessionLocal, engine, read_engine
from llm.iflow_client import close_async_http_client
from models.dataset import Dataset, DatasetStatus
from routers.chat_routes import router as chat_router
from routers.dataset_routes import router as dataset_router
from routers.notebook_routes import router as notebook_router
from routers.project_routes import router as project_router
from utils.chat_cache import get_redis_client
from utils.session_cache import init_session_cache, shutdown_session_cache


class _JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        req_id = getattr(record, "request_id", None)
        if req_id:
            payload["request_id"] = req_id
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def _configure_logging() -> None:
    log_format = os.getenv("LOG_FORMAT", "text").lower()
    handler = logging.StreamHandler()
    if log_format == "json":
        handler.setFormatter(_JsonFormatter())
    else:
        handler.setFormatter(logging.Formatter("%(asctime)s - %(name)s - %(levelname)s - %(message)s"))
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(logging.INFO)


_configure_logging()


def _init_knowledge_sync() -> None:
    logger = logging.getLogger(__name__)
    from rag.vector_store import _load_text_fallback, is_vector_store_available

    if not is_vector_store_available():
        docs = _load_text_fallback()
        logger.info(f"Vector store unavailable; cached {len(docs)} knowledge fallback files")
        return

    knowledge_dir = BASE_DIR / "knowledge"
    if not knowledge_dir.exists():
        logger.warning(f"Knowledge directory not found: {knowledge_dir}")
        return

    txt_files = list(knowledge_dir.glob("*.txt"))
    logger.info(f"Found {len(txt_files)} knowledge files to ingest")
    from rag.ingest_knowledge import ingest

    ingest()
    logger.info("Knowledge base initialized")


async def recover_stuck_datasets() -> int:
    """Mark datasets stranded in 'processing' across a server restart as failed."""
    logger = logging.getLogger(__name__)
    try:
        async with SessionLocal() as session:
            result = await session.execute(
                update(Dataset)
                .where(Dataset.status == DatasetStatus.PROCESSING)
                .values(
                    status=DatasetStatus.FAILED,
                    summary={
                        "error": "Dataset processing was interrupted by a server restart. Please re-upload."
                    },
                )
            )
            await session.commit()
            count = result.rowcount or 0
            if count:
                logger.warning(f"Recovered {count} stuck dataset(s) left in processing state")
            return count
    except Exception as exc:
        logger.warning(f"Could not run stuck-dataset recovery: {exc}")
        return 0


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger = logging.getLogger(__name__)
    logger.info("Starting up Omnix Backend...")

    await init_session_cache()
    await recover_stuck_datasets()

    try:
        await asyncio.to_thread(_init_knowledge_sync)
    except Exception as e:
        logger.warning(f"Could not initialize knowledge base: {e}")

    yield

    await close_async_http_client()
    await shutdown_session_cache()
    try:
        if read_engine is not engine:
            await read_engine.dispose()
        await engine.dispose()
    except Exception:
        pass
    logger.info("Shutting down Omnix Backend...")


settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    lifespan=lifespan,
    docs_url="/docs" if settings.enable_api_docs else None,
    redoc_url="/redoc" if settings.enable_api_docs else None,
    openapi_url="/openapi.json" if settings.enable_api_docs else None,
)

cors_origins = [o.strip().rstrip("/") for o in settings.cors_origin.split(",") if o.strip()] or [
    "http://localhost:3000"
]
# Keep the exact production Vercel origin allowed without opening a wildcard regex
# that would match attacker-registered domains like https://omnix-evil.vercel.app.
if "https://omnix-ruby.vercel.app" not in cors_origins:
    cors_origins.append("https://omnix-ruby.vercel.app")
cors_origin_regex = (settings.cors_origin_regex or "").strip() or None


@app.middleware("http")
async def attach_request_id(request: Request, call_next) -> Response:
    raw_req_id = request.headers.get("X-Request-ID")
    if raw_req_id and len(raw_req_id) <= 128 and all(33 <= ord(c) <= 126 for c in raw_req_id):
        request_id = raw_req_id
    else:
        request_id = str(uuid.uuid4())
    request.state.request_id = request_id
    try:
        response = await call_next(request)
    except Exception:
        logger = logging.getLogger(__name__)
        logger.exception(
            "Unhandled server error on %s %s (request_id=%s)",
            request.method,
            request.url.path,
            request_id,
        )
        response = JSONResponse(
            status_code=500,
            content={"detail": "Internal server error", "request_id": request_id},
        )
    response.headers["X-Request-ID"] = request_id
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


# Starlette 1.11+ natively excludes text/event-stream so SSE token streaming is never buffered.
# compresslevel=4 cuts gzip CPU 2.8x-5.5x vs Starlette default level 9 with <0.6 KB size delta on 18-25 KB JSON.
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=4)

# Added after attach_request_id so CORS wraps error and compressed responses too.
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(project_router, prefix=settings.api_v1_prefix)
app.include_router(dataset_router, prefix=settings.api_v1_prefix)
app.include_router(notebook_router, prefix=settings.api_v1_prefix)
app.include_router(chat_router, prefix=settings.api_v1_prefix)


@app.head("/")
@app.get("/")
async def root() -> dict[str, str]:
    return {"message": "Backend is running"}


@app.get("/ready")
async def readiness() -> JSONResponse:
    checks: dict[str, str] = {"database": "ok", "redis": "ok"}
    healthy = True

    async def _check_db() -> tuple[str, bool]:
        try:
            async with SessionLocal() as session:
                await session.execute(text("SELECT 1"))
            return "ok", True
        except Exception as exc:
            logging.getLogger(__name__).warning("Readiness DB check failed: %s", type(exc).__name__)
            return "error", False

    async def _check_redis() -> str:
        redis_client = get_redis_client()
        if redis_client is None:
            return "in_memory"
        try:
            await redis_client.ping()
            return "ok"
        except Exception as exc:
            logging.getLogger(__name__).warning("Readiness Redis check failed: %s", type(exc).__name__)
            return "degraded"

    (db_status, healthy), redis_status = await asyncio.gather(_check_db(), _check_redis())
    checks["database"] = db_status
    checks["redis"] = redis_status

    status_code = 200 if healthy else 503
    return JSONResponse(
        status_code=status_code,
        content={"status": "ready" if healthy else "degraded", "checks": checks},
    )
