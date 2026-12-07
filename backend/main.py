import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import BASE_DIR, get_settings
from llm.iflow_client import close_async_http_client
from routers.chat_routes import router as chat_router
from routers.dataset_routes import router as dataset_router
from routers.notebook_routes import router as notebook_router
from routers.project_routes import router as project_router
from utils.session_cache import init_session_cache, shutdown_session_cache

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)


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


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger = logging.getLogger(__name__)
    logger.info("Starting up Omnix Backend...")

    await init_session_cache()

    try:
        await asyncio.to_thread(_init_knowledge_sync)
    except Exception as e:
        logger.warning(f"Could not initialize knowledge base: {e}")

    yield

    await close_async_http_client()
    await shutdown_session_cache()
    logger.info("Shutting down Omnix Backend...")


settings = get_settings()
app = FastAPI(title=settings.app_name, lifespan=lifespan)

raw_origins = os.getenv("CORS_ORIGIN", "http://localhost:3000")
cors_origins = [o.strip() for o in raw_origins.split(",") if o.strip()] or ["http://localhost:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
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
