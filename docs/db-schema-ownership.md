# Database Schema Ownership (Single Source of Truth)

Omnix shares a single PostgreSQL database between two ORMs. To avoid migration conflicts or accidental table drops, table ownership is strictly partitioned:

## Drizzle (`frontend/drizzle/`) — Auth Tables ONLY
Owned by Better-auth and managed with `pnpm db:generate` / `pnpm db:push`:
- `user`
- `session`
- `account`
- `verification`
- `jwks`

## SQLAlchemy + Alembic (`backend/models/` & `backend/alembic/`) — App Tables ONLY
Owned by FastAPI backend and managed with `alembic revision` / `alembic upgrade head`:
- `projects`
- `datasets`
- `notebooks`
- `chat_sessions`
- `chat_messages`
- `token_usage`
- `token_transactions` (if enabled)

## Guardrail Rules
1. **Never** create, alter, or drop auth tables (`user`, `session`, `account`, `verification`, `jwks`) inside Alembic migrations.
2. **Never** define app tables (`projects`, `datasets`, `notebooks`, `chat_sessions`, `chat_messages`, `token_usage`) inside `frontend/drizzle/schema.ts`.
3. `backend/models/auth_tables.py` is read-only ORM mapping for foreign-key references (`projects.user_id -> user.id`).
4. Run `python scripts/check_schema_ownership.py` in CI to catch cross-boundary edits early.
