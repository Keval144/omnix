MAX_PROJECTS_PER_USER = 10
DEFAULT_CHAT_PAGE_SIZE = 20
MAX_CHAT_PAGE_SIZE = 100

TABULAR_EXTENSIONS = {".csv", ".xls", ".xlsx"}
ARRAY_EXTENSIONS = {".parquet", ".jsonl", ".npy", ".npz", ".h5"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO_EXTENSIONS = {".wav", ".flac", ".mp3", ".ogg", ".m4a"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv"}
ARCHIVE_EXTENSIONS = {".zip"}

SUPPORTED_DATASET_EXTENSIONS = (
    TABULAR_EXTENSIONS
    | ARRAY_EXTENSIONS
    | IMAGE_EXTENSIONS
    | AUDIO_EXTENSIONS
    | VIDEO_EXTENSIONS
    | ARCHIVE_EXTENSIONS
)

DATASETS_DIRNAME = "datasets"
NOTEBOOKS_DIRNAME = "notebooks"

# Tabular multipart uploads stay capped at 50 MiB so large files never sit in FastAPI RAM.
MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024  # 50 MiB
# Complex data (arrays, images, audio, video, .zip bundles) allows up to 400 MiB via direct S3 upload.
MAX_COMPLEX_UPLOAD_SIZE_BYTES = 400 * 1024 * 1024  # 400 MiB
# 30 minutes so a 400 MiB upload on a ~5 Mbps connection finishes comfortably.
PRESIGNED_URL_EXPIRY_SECONDS = 1800

# Mandatory safety bounds enforced before extracting or scanning any uploaded .zip archive.
MAX_ZIP_UNCOMPRESSED_BYTES = 1536 * 1024 * 1024  # 1.5 GiB
MAX_ZIP_FILES = 10_000
MAX_ZIP_COMPRESSION_RATIO = 10.0
MAX_ZIP_TEXT_COMPRESSION_RATIO = 40.0
MAX_ZIP_ENTRY_BYTES = 400 * 1024 * 1024  # 400 MiB per member

MODALITY_SPECS: dict[str, dict] = {
    "tabular": {
        "extensions": TABULAR_EXTENSIONS,
        "max_bytes": MAX_UPLOAD_SIZE_BYTES,
        "direct_upload_only_above_bytes": MAX_UPLOAD_SIZE_BYTES,
    },
    "array": {
        "extensions": ARRAY_EXTENSIONS,
        "max_bytes": MAX_COMPLEX_UPLOAD_SIZE_BYTES,
        "direct_upload_only_above_bytes": MAX_UPLOAD_SIZE_BYTES,
    },
    "image": {
        "extensions": IMAGE_EXTENSIONS,
        "max_bytes": MAX_COMPLEX_UPLOAD_SIZE_BYTES,
        "direct_upload_only_above_bytes": MAX_UPLOAD_SIZE_BYTES,
    },
    "audio": {
        "extensions": AUDIO_EXTENSIONS,
        "max_bytes": MAX_COMPLEX_UPLOAD_SIZE_BYTES,
        "direct_upload_only_above_bytes": MAX_UPLOAD_SIZE_BYTES,
    },
    "video": {
        "extensions": VIDEO_EXTENSIONS,
        "max_bytes": MAX_COMPLEX_UPLOAD_SIZE_BYTES,
        "direct_upload_only_above_bytes": MAX_UPLOAD_SIZE_BYTES,
    },
    "archive": {
        "extensions": ARCHIVE_EXTENSIONS,
        "max_bytes": MAX_COMPLEX_UPLOAD_SIZE_BYTES,
        "direct_upload_only_above_bytes": MAX_UPLOAD_SIZE_BYTES,
    },
}


def resolve_modality_for_extension(extension: str) -> str:
    ext = extension.lower() if extension.startswith(".") else f".{extension.lower()}"
    if ext in TABULAR_EXTENSIONS:
        return "tabular"
    if ext in ARRAY_EXTENSIONS:
        return "array"
    if ext in IMAGE_EXTENSIONS:
        return "image"
    if ext in AUDIO_EXTENSIONS:
        return "audio"
    if ext in VIDEO_EXTENSIONS:
        return "video"
    if ext in ARCHIVE_EXTENSIONS:
        return "archive"
    return "tabular"


def get_max_upload_bytes_for_extension(extension: str) -> int:
    modality = resolve_modality_for_extension(extension)
    spec = MODALITY_SPECS.get(modality)
    return int(spec["max_bytes"]) if spec else MAX_UPLOAD_SIZE_BYTES


S3_DEFAULT_ENDPOINT_URL = "https://t3.storage.dev"
S3_DEFAULT_REGION = "auto"

DB_POOL_SIZE = 10
DB_MAX_OVERFLOW = 15
DB_POOL_TIMEOUT = 10
DB_POOL_RECYCLE = 1800

RECENT_MESSAGES_WINDOW = 10
SUMMARY_THRESHOLD = 20
MAX_CONTEXT_TOKENS = 4000
SUMMARY_PROMPT_TOKENS = 500
