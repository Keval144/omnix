# AGENTS.md — Omnix Monorepo Guide

This is the single source of truth for coding agents working in the **Omnix** monorepo.

> **Next.js 16 Notice:** `frontend/AGENTS.md` is auto-managed by Next.js — do not delete it, and check `frontend/node_modules/next/dist/docs/` before changing Next.js APIs.

---

## Architecture Overview

Omnix is an **AI-powered data science & ML workspace**:
1. **Auth:** Better-auth (`frontend/`) handles email/password + OAuth (Google, GitHub) and exposes JWKS. FastAPI verifies JWTs via `BETTER_AUTH_JWKS_URL`.
2. **Projects & Sharing:** Users manage up to `MAX_PROJECTS_PER_USER = 10` projects (`POST/GET/PATCH/DELETE /projects`), with optional revocable public share links (`/share/[token]`).
3. **Datasets & EDA:** Users upload CSV/XLS/XLSX files (up to `50 MiB` multipart) or multimodal/array/archive bundles (up to `400 MiB` via direct presigned S3), or pick built-in samples (`customer_churn.csv`, `housing_prices.csv`, `titanic.csv`). Backend profiles datasets asynchronously (tabular via DuckDB/Parquet + pandas; non-tabular via `services/profilers/*` and `zip_guard.py`) and serves paginated, filterable/sortable rows, cell edits, revert, asset previews, and EDA payloads (plus public shared EDA).
4. **AI Chat (SSE):** `POST /chat/message/stream` streams grounded responses over Server-Sent Events using an OpenAI-compatible async client (`gemini-3.8-flash` default, `gemini-3.5-flash-lite` chat model, fallback list) and 22 curated ML/DL `.txt` guides in `backend/knowledge/`.
5. **Notebooks & Execution:** `POST /notebook/generate` builds versioned `.ipynb` notebooks stored in S3 or PostgreSQL (`notebook.content`), with AI cell healing, `.ipynb` / `.py` / Colab export, and share links. Browser-side execution runs in **Pyodide `v0.27.4` (WASM)** (`frontend/lib/pyodide/runner.ts`).

---

## Repository Layout

```text
omnix/
├── backend/
│   ├── main.py                  # FastAPI app, lifespan, CORS, GZip, request ID, / and /ready
│   ├── config.py                # Pydantic Settings (DB, auth, LLM, S3, Redis, pgvector, sandbox)
│   ├── constants.py             # Shared limits, extensions, pool sizes, chat windowing
│   ├── routers/                 # Thin HTTP handlers: project, dataset, notebook, chat
│   ├── services/                # Business logic (project, dataset, duckdb_engine, dataset_query_service, data_cleaning_service, eda, complex_eda, chat, chat_tools, notebook, notebook_fallbacks, rag, execution, experiment, rollup, sample_datasets, summary, token, profilers/)
│   ├── models/                  # SQLAlchemy 2.0 ORM models (app tables + read-only auth_tables.py)
│   ├── schemas/                 # Pydantic request/response schemas
│   ├── prompts/                 # LLM prompt builders (chat_prompts.py, notebook_prompts.py)
│   ├── llm/iflow_client.py      # OpenAI-compatible async HTTP client
│   ├── rag/                     # In-memory BM25 (vector_store.py), optional pgvector_store.py, ingest_knowledge.py
│   ├── knowledge/               # 22 curated ML/DL pipeline .txt guides
│   ├── utils/                   # auth (JWKS JWT), storage (S3/local), redis/session caches, rate limiter, tokens, error handlers
│   ├── alembic/                 # Alembic migrations for app tables ONLY
│   └── tests/                   # pytest suite (architecture, chat tools, dataset grid, sandbox, experiment, pgvector/gallery)
├── frontend/
│   ├── app/                     # Routes: /, (auth)/sign-in|sign-up, dashboard, dashboard/chat/[id], how-it-works, share/[token], api/auth/[...all]
│   ├── features/                # Domain modules: auth, chat, dashboard, how-it-works, landing
│   ├── components/
│   │   ├── common/              # Logo, ThemeSwitch, ErrorBoundary, ErrorState, CommandPalette, BackButton
│   │   ├── layout/              # Header, Footer, MobileNav, BreadcrumbNav
│   │   ├── providers/           # AppProviders, ThemeProvider, PostHogProvider, SmoothScroll
│   │   └── shadcn-ui/           # Base UI + shadcn v4 primitives
│   ├── lib/                     # api client/types, auth, db, hooks, pyodide/runner.ts, reports/eda-report.ts, validation, analytics
│   ├── drizzle/                 # Drizzle schema & migrations for auth tables ONLY
│   └── AGENTS.md                # Auto-managed Next.js 16 notice (do not delete)
├── docs/                        # Docs index and DB ownership
├── scripts/
│   └── check_schema_ownership.py
├── dev.sh                       # Combined local dev runner
└── docker-compose.dev.yml       # Docker dev stack
```

---

## Backend API Surface

All routes except `/`, `/ready`, and explicitly public shared routes require a valid Better-auth JWT.

| Router | Endpoints |
| --- | --- |
| **Health** | `GET /`, `HEAD /`, `GET /ready` |
| **Projects** (`/projects`) | `POST ""`, `GET ""`, `GET /{project_id}`, `PATCH /{project_id}`, `DELETE /{project_id}`, `POST /{project_id}/share`, `DELETE /{project_id}/share`, `GET /shared/{share_token}` (public) |
| **Datasets** (`/datasets`) | `POST /presign`, `POST /confirm`, `POST /upload`, `GET /samples`, `POST /use-sample`, `GET /{project_id}/summary`, `GET /{project_id}/eda`, `GET /shared/{share_token}/eda` (public), `GET /{project_id}/rows`, `PATCH /{project_id}/cells`, `GET /{project_id}/cleaning/audit`, `POST /{project_id}/cleaning/preview`, `POST /{project_id}/cleaning/apply`, `POST /{project_id}/revert`, `GET /{project_id}/assets`, `GET /{project_id}/media-preview`, `GET /{project_id}/download-url`, `GET /{project_id}/download` |
| **Notebook** (`/notebook`) | `POST /generate`, `GET /project/{project_id}`, `GET /download-url`, `GET /download`, `GET /shared/{share_token}` (public), `GET /{notebook_id}`, `GET /{notebook_id}/download`, `GET /{notebook_id}/export-py`, `GET /{notebook_id}/export-colab`, `POST /{notebook_id}/share`, `DELETE /{notebook_id}/share`, `GET /execution/status`, `POST /{notebook_id}/execute-cell`, `POST /{notebook_id}/heal` |
| **Chat** (`/chat`) | `POST /message`, `POST /message/stream`, `GET /messages`, `GET /session/{session_id}`, `GET /session-info/{session_id}`, `GET /history` |

---

## Key Reality Checks & Guardrails

- **Dual-ORM boundary:** Drizzle (`frontend/drizzle/`) owns auth tables (`user`, `session`, `account`, `verification`, `jwks`). SQLAlchemy + Alembic (`backend/models/`, `backend/alembic/`) owns app tables (`projects`, `datasets`, `notebooks`, `chat_sessions`, `chat_messages`, `token_usage`). Always run `python3 scripts/check_schema_ownership.py` after schema changes.
- **RAG defaults to BM25:** In-memory BM25 over `backend/knowledge/*.txt` (22 files) is the default. `pgvector` is optional (`PGVECTOR_ENABLED=true`).
- **Execution sandbox defaults to `disabled`:** `backend/services/execution_service.py` supports `disabled` (default), `e2b` (isolated Firecracker microVMs via `E2B_API_KEY`), and opt-in `subprocess` (local dev only). Never execute untrusted LLM-generated code directly in the FastAPI process. Primary user execution is browser-side Pyodide `v0.27.4` WASM.
- **Storage fallback:** When S3 env vars (`S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) are unset, notebooks are stored in PostgreSQL (`notebook.content`).
- **Redis fallback:** When `REDIS_URL` is unset, caching and session state degrade gracefully to PostgreSQL + in-memory caches.
- **Async hygiene:** Never block the FastAPI event loop with pandas/openpyxl or synchronous I/O; use `asyncio.to_thread`.
- **Ownership scoping:** Always scope DB queries by `current_user.user_id`.
- **Frontend UI primitives:** Components in `frontend/components/shadcn-ui/` are built on `@base-ui/react` + shadcn v4 (use `render={<Link ... />}` with `nativeButton={false}` instead of `asChild`).
- **GZip & SSE:** `GZipMiddleware` is enabled in `backend/main.py` (`minimum_size=1024`); Starlette 1.11+ excludes `text/event-stream` so SSE streaming is never buffered.

---

## Verification Commands

```bash
# Frontend
cd frontend && pnpm lint && pnpm build

# Backend
cd backend && source venv/bin/activate && pytest

# Schema ownership
python3 scripts/check_schema_ownership.py
```

---

## Maintenance

- Never commit `.env` files or secrets.
- Keep `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, and `docs/` in sync whenever routes, models, env vars, or architecture change.
