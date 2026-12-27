# AGENTS.md — Omnix Monorepo Guide

This guide helps coding agents and developers understand the **actual** architecture, conventions, and pitfalls of the Omnix repository.

> **Next.js Notice:** `frontend/AGENTS.md` contains an auto-generated Next.js 16 warning — follow it when editing frontend code (Next.js 16 has breaking changes vs. older training data; check `frontend/node_modules/next/dist/docs/`).

---

## What Omnix Is

Omnix is an **AI-powered data science & ML notebook platform**:
1. Users sign in via **Better-auth** (email/password, Google, GitHub OAuth) with JWT verification.
2. Users create a **project** (currently capped at `MAX_CHATS = 10` / `MAX_PROJECTS_PER_USER = 10`), upload a **CSV/XLSX dataset** (direct-to-S3 presign or multipart upload), and `dataset_analyzer.py` profiles it.
3. Users **chat** with an AI assistant over **SSE streaming** (`POST /chat/message/stream`) grounded in the dataset summary and ML knowledge base.
4. Users **generate** a structured Jupyter `.ipynb` notebook (`POST /notebook/generate`) via LLM + fallback deterministic template, stored in S3 or PostgreSQL (`notebook.content`), then download it.

---

## Repository Layout

```text
omnix/
├── docs/                        # Strategy, competitor analysis, UI/UX audit, roadmap
├── frontend/                    # Next.js 16 (App Router), React 19, TS, Tailwind 4, Biome
│   ├── app/                     # Routes: /, (auth)/sign-in|sign-up, dashboard, dashboard/chat/[id]
│   ├── features/                # Feature modules: auth, chat, dashboard, landing
│   ├── components/
│   │   ├── common/              # Logo, ThemeSwitch, ErrorBoundary, LoadingSpinner
│   │   ├── layout/              # Header, Footer, MobileNav, BreadcrumbNav
│   │   ├── providers/           # AppProviders, ThemeProvider, SmoothScroll (Lenis)
│   │   └── shadcn-ui/           # Base UI + shadcn v4 primitives
│   ├── lib/
│   │   ├── api/                 # API client & TS types (client.ts, types.ts)
│   │   ├── auth/                # Better-auth client/server config & plugins
│   │   ├── hooks/               # SWR & action hooks (use-chat, use-projects, use-upload, use-download)
│   │   └── db.ts                # Drizzle DB client (auth schema)
│   ├── drizzle/                 # Drizzle schema & migrations (auth tables)
│   └── AGENTS.md                # Auto-managed Next.js 16 agent rules (do not delete)
└── backend/                     # FastAPI, Python 3, SQLAlchemy 2.0 async, Alembic
    ├── main.py                  # App entry, CORS, lifespan (session cache + BM25 knowledge load)
    ├── config.py                # Pydantic Settings (env vars, LLM, S3, Redis, JWKS)
    ├── constants.py             # Shared constants (page sizes, S3 defaults, dir names)
    ├── routers/                 # project_routes, dataset_routes, notebook_routes, chat_routes
    ├── services/                # Business logic (chat, dataset, dataset_analyzer, notebook, project, rag, summary, token, execution)
    ├── models/                  # SQLAlchemy ORM models (auth_tables, project, dataset, notebook, chat, token)
    ├── schemas/                 # Pydantic request/response schemas
    ├── prompts/                 # LLM prompt builders (chat_prompts.py, notebook_prompts.py)
    ├── llm/iflow_client.py      # OpenAI-compatible async HTTP client (default: gemini-3.8-flash)
    ├── rag/                     # In-memory BM25 search (vector_store.py) & loader (ingest_knowledge.py)
    ├── knowledge/               # 15 curated ML pipeline `.txt` guides
    ├── utils/                   # auth (JWKS JWT), storage (S3/local), redis caches, rate limiter, tokens
    ├── alembic/                 # Alembic migrations (app tables)
    └── tests/                   # Backend architecture & unit tests (pytest)
```

---

## Important Reality Checks (vs. Older Docs)

- **RAG is BM25, not ChromaDB:** `backend/rag/vector_store.py` is a pure-Python in-memory BM25 index over the 15 `.txt` files in `backend/knowledge/`. There is no vector DB or PyTorch dependency.
- **Default LLM is `gemini-3.8-flash`:** `backend/config.py` defaults `IFLOW_API_URL` to Gemini's OpenAI-compatible endpoint (`IFLOW_MODEL=gemini-3.8-flash`), not Qwen3-235b.
- **`execution_service.py` is NOT wired & NOT sandboxed:** `execute_notebook()` runs `papermill` directly. **Do NOT expose it as a public API endpoint without real container/microVM sandboxing (E2B, Modal, Firecracker).**
- **No Project `DELETE` or `PATCH` routes yet:** `backend/routers/project_routes.py` only has `POST ""`, `GET ""`, and `GET "/{project_id}"`.
- **Dual ORM warning:** Better-auth tables are managed with **Drizzle** (`frontend/drizzle/`). Application tables are managed with **SQLAlchemy + Alembic** (`backend/models/` & `backend/alembic/`). Do not accidentally overwrite auth tables from Alembic or vice versa.
- **Storage fallback:** When S3 env vars are unset, notebooks are saved as JSON in PostgreSQL (`notebook.content`) rather than on local disk.

---

## Key Commands

### Frontend (`cd frontend`)
```bash
pnpm install              # Install dependencies
pnpm dev                  # Dev server on http://localhost:3000
pnpm build                # Production build (verifies TypeScript + Next.js)
pnpm lint                 # Biome check (lint + format check)
pnpm format               # Biome format --write
pnpm db:generate          # Generate Drizzle migrations
pnpm db:push              # Push Drizzle schema
```

### Backend (`cd backend`)
```bash
source venv/bin/activate
uvicorn main:app --reload --port 8000
pytest                    # Run backend tests
alembic upgrade head      # Apply migrations
alembic revision --autogenerate -m "description"
```

---

## Backend API Surface

| Router | Endpoints |
| --- | --- |
| `health` | `GET /`, `HEAD /` |
| `projects` | `POST /projects`, `GET /projects`, `GET /projects/{project_id}`, `PATCH /projects/{project_id}`, `DELETE /projects/{project_id}` |
| `datasets` | `POST /datasets/presign`, `POST /datasets/confirm`, `POST /datasets/upload`, `GET /datasets/samples`, `POST /datasets/use-sample`, `GET /datasets/{project_id}/summary`, `GET /datasets/{project_id}/download-url`, `GET /datasets/{project_id}/download` |
| `notebook` | `POST /notebook/generate`, `GET /notebook/project/{project_id}`, `GET /notebook/{notebook_id}`, `GET /notebook/download-url`, `GET /notebook/download`, `GET /notebook/{notebook_id}/download` |
| `chat` | `POST /chat/message`, `POST /chat/message/stream`, `GET /chat/messages`, `GET /chat/session/{session_id}`, `GET /chat/session-info/{session_id}`, `GET /chat/history` |

All non-health routes require a valid Better-auth JWT verified via `BETTER_AUTH_JWKS_URL`.

---

## Conventions & Guardrails

1. **Frontend:**
   - Linting & formatting use **Biome** (`frontend/biome.json`), not ESLint/Prettier.
   - Keep feature code inside `frontend/features/<domain>/components/`.
   - Reuse primitives in `frontend/components/shadcn-ui/` (note: built on `@base-ui/react` + shadcn v4 — e.g., use `render={<Link ... />}` with `nativeButton={false}` instead of `asChild`).
   - Run `pnpm lint` and `pnpm build` after frontend edits.
2. **Backend:**
   - Keep HTTP handling thin in `routers/`, put business logic in `services/`, and validate payloads with `schemas/`.
   - Never block the async event loop with pandas/openpyxl or sync I/O; use `asyncio.to_thread` or the existing executor pattern (`dataset_analyzer.py`).
   - Always scope DB queries by `current_user.user_id` (ownership checks).
   - Never execute untrusted LLM-generated code inside the FastAPI process.
   - Run `pytest` after backend edits.
3. **Maintenance:**
   - Never commit `.env` files or secrets.
   - Keep `docs/` and this `AGENTS.md` in sync when adding routes, changing models, or updating environment variables.
