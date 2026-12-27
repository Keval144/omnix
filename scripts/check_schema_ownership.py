#!/usr/bin/env python3
"""Verify Drizzle and Alembic schema boundaries do not drift."""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUTH_TABLES = {"user", "session", "account", "verification", "jwks"}
APP_TABLES = {"projects", "datasets", "notebooks", "chat_sessions", "chat_messages", "token_usage"}


def main() -> int:
    errors: list[str] = []

    strict = "--strict" in sys.argv
    drizzle_schema = ROOT / "frontend" / "drizzle" / "schema.ts"
    if drizzle_schema.exists():
        content = drizzle_schema.read_text(encoding="utf-8")
        for table in sorted(APP_TABLES):
            if re.search(rf'pgTable\(\s*["\']{re.escape(table)}["\']', content):
                msg = f"Drizzle schema mirrors Alembic-owned table '{table}' ({drizzle_schema})"
                if strict:
                    errors.append(msg)
                else:
                    print(f"WARN: {msg}")

    alembic_env = ROOT / "backend" / "alembic" / "env.py"
    if alembic_env.exists():
        env_text = alembic_env.read_text(encoding="utf-8")
        if "include_object" not in env_text:
            print("NOTE: Consider adding include_object filter to backend/alembic/env.py to skip auth tables.")

    migrations_dir = ROOT / "backend" / "alembic" / "versions"
    if migrations_dir.exists():
        for mig in sorted(migrations_dir.glob("*.py")):
            text = mig.read_text(encoding="utf-8")
            # Only flag newer migrations after the legacy bootstrap snapshot.
            if mig.name.startswith("68857a66df10"):
                continue
            for table in AUTH_TABLES:
                if re.search(rf'op\.(drop_table|create_table)\(\s*["\']{re.escape(table)}["\']', text):
                    errors.append(f"Alembic migration {mig.name} must not create/drop auth table '{table}'")

    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    print("Schema ownership check passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
