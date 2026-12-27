# Database Schema Ownership

Omnix shares a **single PostgreSQL database** between two ORMs. To avoid migration conflicts or accidental table drops, ownership is strictly partitioned.

## Drizzle (`frontend/drizzle/`) — Auth Tables Only

Managed by Better-auth and updated with `pnpm db:generate` / `pnpm db:push`:

- `user`
- `session`
- `account`
- `verification`
- `jwks`

## SQLAlchemy + Alembic (`backend/models/` & `backend/alembic/`) — App Tables Only

Managed by the FastAPI backend and updated with `alembic revision` / `alembic upgrade head`:

- `projects`
- `datasets`
- `notebooks`
- `chat_sessions`
- `chat_messages`
- `token_usage`

## Rules

1. **Never** create or drop auth tables (`user`, `session`, `account`, `verification`, `jwks`) in new Alembic migrations.
2. **Never** define app tables (`projects`, `datasets`, `notebooks`, `chat_sessions`, `chat_messages`, `token_usage`) inside `frontend/drizzle/schema.ts`.
3. `backend/models/auth_tables.py` is a read-only SQLAlchemy mapping used only for foreign-key references (e.g. `projects.user_id -> user.id`).
4. Verify boundaries with:
   ```bash
   python3 scripts/check_schema_ownership.py
   # Fail on Drizzle warnings too:
   python3 scripts/check_schema_ownership.py --strict
   ```
