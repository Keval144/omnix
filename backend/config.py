from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from constants import (
    DATASETS_DIRNAME,
    NOTEBOOKS_DIRNAME,
    S3_DEFAULT_ENDPOINT_URL,
    S3_DEFAULT_REGION,
)

BASE_DIR = Path(__file__).resolve().parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Omnix Backend"
    api_v1_prefix: str = ""
    enable_api_docs: bool = Field(default=False, alias="ENABLE_API_DOCS")
    database_url: str = Field(..., alias="DATABASE_URL")
    database_read_url: str | None = Field(default=None, alias="DATABASE_READ_URL")
    db_pool_size: int = Field(default=10, alias="DB_POOL_SIZE")
    db_max_overflow: int = Field(default=15, alias="DB_MAX_OVERFLOW")
    db_pool_timeout: int = Field(default=10, alias="DB_POOL_TIMEOUT")
    dataset_executor_workers: int = Field(default=0, alias="DATASET_EXECUTOR_WORKERS")
    llm_max_concurrency: int = Field(default=64, alias="LLM_MAX_CONCURRENCY")
    llm_cb_failure_threshold: int = Field(default=5, alias="LLM_CB_FAILURE_THRESHOLD")
    llm_cb_cooldown_seconds: float = Field(default=30.0, alias="LLM_CB_COOLDOWN_SECONDS")
    daily_token_quota_per_user: int = Field(default=2_000_000, alias="DAILY_TOKEN_QUOTA_PER_USER")
    better_auth_url: str = Field(..., alias="BETTER_AUTH_URL")
    better_auth_jwks_url: str | None = Field(default=None, alias="BETTER_AUTH_JWKS_URL")
    cors_origin: str = Field(default="http://localhost:3000", alias="CORS_ORIGIN")
    cors_origin_regex: str | None = Field(default=None, alias="CORS_ORIGIN_REGEX")

    iflow_api_key: str | None = Field(default=None, alias="IFLOW_API_KEY")
    iflow_model: str = Field(default="gemini-3.8-flash", alias="IFLOW_MODEL")
    iflow_chat_model: str = Field(default="gemini-3.5-flash-lite", alias="IFLOW_CHAT_MODEL")
    iflow_fallback_models: str = Field(
        default="gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest",
        alias="IFLOW_FALLBACK_MODELS",
    )
    iflow_api_url: str = Field(
        default="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        alias="IFLOW_API_URL",
    )
    iflow_use_env_proxy: bool = Field(default=False, alias="IFLOW_USE_ENV_PROXY")

    s3_endpoint_url: str = Field(
        default=S3_DEFAULT_ENDPOINT_URL,
        validation_alias=AliasChoices("S3_ENDPOINT_URL", "AWS_ENDPOINT_URL_S3", "AWS_ENDPOINT_URL"),
    )
    s3_bucket_name: str | None = Field(
        default=None,
        validation_alias=AliasChoices("S3_BUCKET_NAME", "AWS_S3_BUCKET_NAME", "TIGRIS_BUCKET_NAME"),
    )
    s3_access_key_id: str | None = Field(
        default=None,
        validation_alias=AliasChoices("S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID"),
    )
    s3_secret_access_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY"),
    )
    s3_region: str = Field(
        default=S3_DEFAULT_REGION,
        validation_alias=AliasChoices("S3_REGION", "AWS_REGION"),
    )
    redis_url: str | None = Field(
        default=None,
        validation_alias=AliasChoices("REDIS_URL", "UPSTASH_REDIS_URL"),
    )
    chat_cache_ttl_seconds: int = Field(default=300, alias="CHAT_CACHE_TTL_SECONDS")
    chat_cache_max_messages: int = Field(default=50, alias="CHAT_CACHE_MAX_MESSAGES")
    pgvector_enabled: bool = Field(default=False, alias="PGVECTOR_ENABLED")
    pgvector_table: str = Field(default="knowledge_embeddings", alias="PGVECTOR_TABLE")
    embedding_model: str = Field(default="text-embedding-004", alias="EMBEDDING_MODEL")
    embedding_api_url: str | None = Field(default=None, alias="EMBEDDING_API_URL")

    # Safe server-side cell execution (disabled by default on Render; prefer E2B microVMs)
    execution_sandbox_mode: str = Field(default="disabled", alias="EXECUTION_SANDBOX_MODE")
    e2b_api_key: str | None = Field(default=None, alias="E2B_API_KEY")
    e2b_api_url: str = Field(default="https://api.e2b.dev", alias="E2B_API_URL")
    cell_exec_timeout_seconds: int = Field(default=15, alias="CELL_EXEC_TIMEOUT_SECONDS")
    cell_exec_max_memory_mb: int = Field(default=512, alias="CELL_EXEC_MAX_MEMORY_MB")
    cell_exec_rate_limit_per_min: int = Field(default=10, alias="CELL_EXEC_RATE_LIMIT_PER_MIN")
    # Optional serverless GPU compute tier (Modal / RunPod) — disabled by default.
    gpu_worker_url: str | None = Field(default=None, alias="GPU_WORKER_URL")
    gpu_worker_api_key: str | None = Field(default=None, alias="GPU_WORKER_API_KEY")
    storage_quota_bytes_per_user: int = Field(
        default=2 * 1024 * 1024 * 1024,  # 2 GiB default per user
        alias="STORAGE_QUOTA_BYTES_PER_USER",
    )

    @property
    def is_redis_configured(self) -> bool:
        return bool(self.redis_url and self.redis_url.strip())

    @property
    def storage_root(self) -> Path:
        return BASE_DIR / "storage"

    @property
    def datasets_prefix(self) -> str:
        return DATASETS_DIRNAME

    @property
    def notebooks_prefix(self) -> str:
        return NOTEBOOKS_DIRNAME

    @property
    def is_s3_configured(self) -> bool:
        return bool(
            self.s3_bucket_name
            and self.s3_access_key_id
            and self.s3_secret_access_key
        )

    @property
    def resolved_jwks_url(self) -> str:
        return self.better_auth_jwks_url or f"{self.better_auth_url.rstrip('/')}/api/auth/jwks"

    @property
    def resolved_jwt_issuer(self) -> str:
        return self.better_auth_url.rstrip("/")

    @property
    def resolved_jwt_audience(self) -> str:
        return self.better_auth_url.rstrip("/")


@lru_cache
def get_settings() -> Settings:
    return Settings()
