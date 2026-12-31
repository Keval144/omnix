# Omnix

AI-powered data science & machine learning workspace for exploring datasets, chatting with a grounded ML mentor, generating executable Jupyter notebooks, and running Python directly in the browser via WebAssembly.

[![Watch the Omnix launch video](brag-output/brag.jpg)](brag-output/brag.mp4)

> [Watch the 21s launch video](brag-output/brag.mp4) · Live at [omnix-ruby.vercel.app](https://omnix-ruby.vercel.app) · Generated with `/brag` & HyperFrames (source: [brag-output/omnix-brag.html](brag-output/omnix-brag.html), share copy: [brag-output/share-copy.txt](brag-output/share-copy.txt))

## Features

- **Auth & Workspaces** — Email/password and OAuth (Google, GitHub) via Better-auth with JWKS-verified JWTs. Projects are scoped per user (up to 10 projects per user) with rename, delete, task/target controls, and revocable public share links (`/share/[token]`).
- **Dataset Upload, Samples & Profiling** — Upload CSV/XLS/XLSX files (up to 50 MiB multipart) or multimodal/array/archive bundles (`.parquet`, `.jsonl`, `.npy`, `.npz`, `.h5`, images, audio, video, `.zip` up to 400 MiB via direct-to-S3 presign), or start with built-in sample datasets (`customer_churn.csv`, `housing_prices.csv`, `titanic.csv`). Automatic profiling runs off the async event loop.
- **Interactive Spreadsheet & EDA** — Paginated dataset grid with cell editing, row add/delete, type-aware per-column filters, global search (`contains`, `exact`, `regex`), sorting, and in-app theme-aware EDA with shareable public reports (`/share/[token]?tab=eda`).
- **Grounded AI Chat (SSE Streaming)** — Streaming chat backed by an OpenAI-compatible async LLM client (`gemini-3.8-flash` default, configurable fallbacks) and 22 curated ML/DL guides indexed with in-memory BM25 (plus optional `pgvector` semantic search).
- **Notebook Generation, Healing & Export** — Generates versioned `.ipynb` notebooks stored in S3 or PostgreSQL (`notebook.content`), with cell-level AI self-healing, share links, `.ipynb` download, and `.py` export.
- **Safe Code Execution** — Zero-backend-cost browser execution via **Pyodide `v0.27.4`** (WASM) with automatic dataset mounting, charts, and DataFrame/Series table rendering. Optional server-side cell execution defaults to `disabled` and supports isolated `e2b` Firecracker microVMs (or explicit opt-in `subprocess` for local dev).

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js `16.5.3` (App Router, Turbopack), React `19.2.3`, TypeScript 5, Tailwind CSS 4, Biome `2.2.0`, `@base-ui/react` + shadcn v4, SWR, Drizzle ORM |
| **Backend** | FastAPI `0.168.5`, Uvicorn `0.58.0`, SQLAlchemy `2.1.10` (async), Alembic `1.20.1`, Pydantic Settings, pandas `3.1.2`, scikit-learn `1.10.0`, nbformat `5.11.1` |
| **Auth** | Better-auth `1.5.5` (JWT + JWKS verification) |
| **Data & Cache** | PostgreSQL (shared with strict Drizzle/Alembic ownership), optional Redis / Upstash cache, optional `pgvector` |
| **Storage** | S3-compatible object storage (e.g. Tigris) with PostgreSQL fallback for notebooks |
| **Execution** | Pyodide `v0.27.4` (browser WASM); optional E2B sandbox |

## Repository Structure

```text
omnix/
├── backend/                 # FastAPI async API, services, RAG, Alembic migrations, pytest
├── frontend/                # Next.js 16 App Router app, features, UI primitives, Drizzle schema
├── docs/                    # Architecture and database ownership docs
├── scripts/                 # Repo checks (check_schema_ownership.py)
├── dev.sh                   # Starts backend (:8000) and frontend (:3000) together
└── docker-compose.dev.yml   # Containerized backend + frontend dev setup
```

## Quick Start

### Prerequisites

- Node.js 20+ and `pnpm`
- Python 3.12+ (with `venv`)
- PostgreSQL database URL
- Optional: Redis URL, S3-compatible bucket credentials, and an LLM API key (`IFLOW_API_KEY`)

### 1. Configure Environment Variables

Copy the example env files and fill in your values:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Never commit `.env` files or secrets.

### 2. Run Database Migrations

Omnix uses **two separate migration tools** on a single PostgreSQL database (see [docs/db-schema-ownership.md](docs/db-schema-ownership.md)):

```bash
# Auth tables (Drizzle)
cd frontend && pnpm install && pnpm db:push

# Application tables (Alembic)
cd ../backend && python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
```

### 3. Start Dev Servers

From the repo root:

```bash
./dev.sh
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- Interactive API docs (FastAPI): `http://localhost:8000/docs`
- Health / readiness: `GET /` and `GET /ready`

Logs are written to `logs/backend.log` and `logs/frontend.log`.

#### Alternative: Docker Compose

```bash
docker compose -f docker-compose.dev.yml up --build
```

## Common Commands

| Task | Command |
| --- | --- |
| Frontend lint (Biome) | `cd frontend && pnpm lint` |
| Frontend format | `cd frontend && pnpm format` |
| Frontend production build | `cd frontend && pnpm build` |
| Backend tests | `cd backend && source venv/bin/activate && pytest` |
| Schema ownership check | `python3 scripts/check_schema_ownership.py` |

## Documentation

- [docs/README.md](docs/README.md) — Documentation index
- [docs/db-schema-ownership.md](docs/db-schema-ownership.md) — Drizzle vs. Alembic table ownership rules
- [CONTRIBUTING.md](CONTRIBUTING.md) — Local workflow, checks, and PR conventions
- [AGENTS.md](AGENTS.md) — Architecture & guardrails for coding agents
- [frontend/README.md](frontend/README.md) — Frontend setup and structure
