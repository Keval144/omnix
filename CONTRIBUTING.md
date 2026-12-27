# Contributing to Omnix

Thanks for contributing to Omnix! This guide covers local setup, required checks, and repository conventions.

## Local Setup

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Install dependencies:
   ```bash
   cd frontend && pnpm install
   cd ../backend && python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt
   ```
3. Apply migrations (see [docs/db-schema-ownership.md](docs/db-schema-ownership.md)):
   ```bash
   cd frontend && pnpm db:push
   cd ../backend && source venv/bin/activate && alembic upgrade head
   ```
4. Start both servers from the repo root:
   ```bash
   ./dev.sh
   ```
   Or with Docker Compose:
   ```bash
   docker compose -f docker-compose.dev.yml up --build
   ```

## Required Checks Before Opening a PR

Run every check relevant to the areas you changed:

```bash
# Frontend (Biome lint/format check + TypeScript/Next.js production build)
cd frontend && pnpm lint && pnpm build

# Backend (pytest)
cd backend && source venv/bin/activate && pytest

# Dual-ORM schema boundary check
python3 scripts/check_schema_ownership.py
```

If you changed database models or migrations, also run:

```bash
python3 scripts/check_schema_ownership.py --strict
```

## Coding Conventions

### Frontend (`frontend/`)
- Linting and formatting use **Biome** (`frontend/biome.json`), not ESLint or Prettier.
- Organize domain code under `frontend/features/<domain>/components/`.
- Reuse UI primitives in `frontend/components/shadcn-ui/` (built on `@base-ui/react` + shadcn v4).
- Next.js 16 has breaking changes vs. older releases — check `frontend/AGENTS.md` and `frontend/node_modules/next/dist/docs/` before modifying framework APIs.

### Backend (`backend/`)
- Keep HTTP handling thin in `routers/`; put business logic in `services/` and validation in `schemas/`.
- Always scope queries by `current_user.user_id` for user-owned resources.
- Never block the async event loop with synchronous pandas/openpyxl or file I/O; offload with `asyncio.to_thread` or the existing executor pattern.
- Never execute untrusted LLM-generated Python directly inside the FastAPI web process. Server-side execution defaults to `disabled` and must go through `services/execution_service.py` (`e2b` microVMs in production); browser execution uses Pyodide WASM.

### Database & Migrations
- Auth tables (`user`, `session`, `account`, `verification`, `jwks`) are owned by **Drizzle** (`frontend/drizzle/`).
- App tables (`projects`, `datasets`, `notebooks`, `chat_sessions`, `chat_messages`, `token_usage`) are owned by **SQLAlchemy + Alembic** (`backend/models/` & `backend/alembic/`).
- Never create or drop tables across the other ORM's boundary.

## Pull Requests

- Keep PRs focused and small.
- Describe what changed, why, and how you tested it.
- Update docs (`README.md`, `AGENTS.md`, `docs/`) when adding/changing routes, models, or environment variables.
- Never commit `.env` files, API keys, or other secrets.
