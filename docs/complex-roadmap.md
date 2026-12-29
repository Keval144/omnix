# Omnix Complex Data & Multimodal Roadmap (`400 MiB` + `.zip` + NN / Images / Audio / Video)

This roadmap tracks the end-to-end implementation of complex data support in Omnix on top of the existing CSV/Excel workspace. Every checkbox represents real code implemented and verified in this repository.

---

## Architecture Principles
- **Keep CSV/XLSX 100% untouched** — `modality="tabular"` continues through DuckDB + `DatasetSpreadsheet`.
- **Single `.zip` bundles + raw media files, capped at `400 MiB`** via direct S3/Tigris presigned uploads (`/datasets/presign` → PUT → `/datasets/confirm`). Multipart `/datasets/upload` stays capped at `50 MiB`.
- **Keep raw `.zip` intact** for cheap one-click Colab/Kaggle GPU downloads; store compact JSON manifests + derived metadata in storage / `datasets.summary`.
- **Zero-trust file handling** — zip-slip, zip-bomb, symlink, nested archive, encryption, file-count, compression-ratio, and magic-byte validation run before profiling.
- **Real upload progress bar** — `XMLHttpRequest` progress (`%`, `MB / MB`, speed `MB/s`, ETA, phase, cancel) for both presigned S3 PUT and multipart fallback.
- **Isolated native tools** — `ffprobe` runs via safe argv subprocesses with stripped env and strict timeouts; never execute untrusted code inside FastAPI.

---

## Phase 0 — Modality-Agnostic Foundation & `400 MiB` Upload Progress Bar
- [x] Add `MODALITY_SPECS`, `MAX_COMPLEX_UPLOAD_SIZE_BYTES = 400 MiB`, `PRESIGNED_URL_EXPIRY_SECONDS = 1800`, and zip safety constants in `backend/constants.py`
- [x] Add `modality`, `asset_count`, and `manifest_path` columns to `Dataset` model (`backend/models/dataset.py`) + Alembic migration `20261229_0006_add_dataset_modality.py`
- [x] Implement `backend/utils/zip_guard.py` (zip-slip, zip-bomb, max files, compression ratio, nested zip, symlink, encrypted entry, magic-byte inspection)
- [x] Enforce `50 MiB` multipart cap vs `400 MiB` direct S3 cap and auto-detect `modality` in `backend/services/dataset_service.py`
- [x] Expose `modality`, `asset_count`, `manifest_path` in `backend/schemas/dataset_schema.py`
- [x] Upgrade `uploadDatasetFile()` in `frontend/lib/api/client.ts` with `XMLHttpRequest` progress tracking (`onProgress` + `AbortSignal`)
- [x] Build reusable `frontend/components/common/upload-progress-bar.tsx` (progress %, bytes, speed, ETA, phase, cancel)
- [x] Wire progress bar and expanded file `accept` list into `useUploadDataset`, `createProject`, `NewChatModal`, `ProjectSidebar`, and `chat-page-view.tsx`

## Phase 1 — Neural Networks on Tabular & Array Data
- [x] Implement `backend/services/profilers/array_profiler.py` (`.parquet`, `.jsonl`, `.npy`, `.npz`, `.h5` shape/dtype/stats/NaN/VRAM + NN-vs-GBDT advisor)
- [x] Reuse/upgrade `deep_learning` template + prompt context in `backend/prompts/notebook_prompts.py` (enriched `_compact_dataset_info` with modality, VRAM, advisor, warnings)
- [x] Add `GET /notebook/{notebook_id}/export-colab` endpoint in `backend/routers/notebook_routes.py` (T4 GPU metadata + CUDA check + presigned dataset download cell)
- [x] Wire **"Colab"** button in `frontend/features/chat/components/notebook-viewer.tsx` to `exportNotebookColab`
- [x] Add **NN vs GBDT Advisor** + **Array/Tensor Summary Table** in `ComplexDatasetInspector`

## Phase 2 — Images & Computer Vision (`.zip` + Single Images)
- [x] Implement `backend/services/profilers/image_profiler.py` (PNG/JPEG/WEBP header parser + optional Pillow fast path, folder-per-class / CSV / COCO labels, corrupt check, SHA-256 duplicate detection, manifest builder)
- [x] Preserve `computer_vision` template & knowledge guide (`backend/knowledge/computer_vision_pipeline.txt`) with enriched modality prompt metadata in `backend/prompts/notebook_prompts.py`
- [x] Build **Image Gallery & CV Inspector** in `ComplexDatasetInspector` (class distribution, resolution stats, corrupt/duplicate badges, filter pills, inline authenticated preview images, paginated asset grid)

## Phase 3 — Audio & Speech (`.wav`, `.flac`, `.mp3`, `.ogg`, `.m4a`, or `.zip`)
- [x] Implement `backend/services/profilers/audio_profiler.py` (safe `ffprobe` metadata + WAV RMS/clipping/silence analysis, mixed sample-rate & mono/stereo warnings, folder-per-class `.zip` support)
- [x] Add curated RAG guide `backend/knowledge/audio_pipeline.txt`
- [x] Add `"audio"` section template & prompt in `backend/prompts/notebook_prompts.py`
- [x] Build **Audio Inspector** in `ComplexDatasetInspector` (duration/clipping/silent metric cards, class filters, lazy inline `<audio controls>` playback)

## Phase 4 — Video & Temporal Multimodal (`.mp4`, `.mov`, `.webm`, `.mkv`, or `.zip`)
- [x] Implement `backend/services/profilers/video_profiler.py` (safe `ffprobe` codec/FPS/VFR/resolution/bitrate/audio-track inspection, `.zip` bundle support)
- [x] Add curated RAG guide `backend/knowledge/video_pipeline.txt`
- [x] Add `"video"` section template & prompt in `backend/prompts/notebook_prompts.py`
- [x] Build **Video Inspector** in `ComplexDatasetInspector` (avg FPS / VFR / no-audio cards, codec & resolution stats, asset manifest filters)

## Phase 5 — Unified Manifest API, Chat Tool, GPU Hook & Verification
- [x] Add `GET /datasets/{project_id}/assets` (paginated, filterable by `label`, `flag`, `search`) and `GET /datasets/{project_id}/media-preview` in `backend/routers/dataset_routes.py`
- [x] Add `analyze_any_dataset_async()` modality dispatcher in `backend/services/dataset_analyzer.py`
- [x] Add `execute_query_assets_tool()` helper in `backend/services/chat_tools.py` for non-tabular manifests
- [x] Add optional `GPU_WORKER_URL` / `GPU_WORKER_API_KEY` / `STORAGE_QUOTA_BYTES_PER_USER` config in `backend/config.py` and `gpu_worker_configured` status reporting in `backend/services/execution_service.py` (disabled by default)
- [x] Wire `DatasetInspector` (`frontend/features/chat/components/dataset-inspector.tsx`) to dispatch non-tabular modalities to `ComplexDatasetInspector`
- [x] Add comprehensive tests in `backend/tests/test_complex_data_pipeline.py` (zip-guard, 400 MiB vs 50 MiB limits, array/image/audio/video profilers using real `ffmpeg` fixtures, prompts/RAG, `query_assets`, GPU status)
- [x] Verified: Alembic `20261229_0006` applied, `python3 scripts/check_schema_ownership.py` passed, `pytest` **97 passed**, `pnpm lint` **0 errors**, `pnpm build` **passed (36/36 routes)**
