# Contributing to Omnix

Thanks for helping improve Omnix!

## Local Setup

1. Start PostgreSQL & Redis:
   ```bash
   docker compose -f docker-compose.dev.yml up -d
   ```
2. Start the backend (`backend/`):
   ```bash
   cd backend
   python -m venv venv && source venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
3. Start the frontend (`frontend/`):
   ```bash
   cd frontend
   pnpm install
   pnpm dev
   ```

## Checks Before Opening a PR

- **Frontend:** `cd frontend && pnpm lint && pnpm build`
- **Backend:** `cd backend && pytest`
- **Schema ownership:** `python scripts/check_schema_ownership.py`

## Conventions

- Frontend uses **Biome** (not ESLint/Prettier) and **@base-ui/react** primitives in `frontend/components/shadcn-ui/`.
- Auth tables are managed by **Drizzle** (`frontend/drizzle/`); app tables are managed by **SQLAlchemy + Alembic** (`backend/alembic/`).
- Never execute untrusted LLM-generated Python inside the FastAPI process — in-browser execution uses Pyodide WebAssembly.
- Never commit `.env` files or secrets.
