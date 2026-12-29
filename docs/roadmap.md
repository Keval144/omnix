# Omnix Roadmap — Product, Performance, UI/UX & 1M-Request Architecture

This document replaces all previous roadmaps (`roadmap.md`, `roadmap.html`, `new-roadmap.md`). Every item is grounded in the current Omnix monorepo (Next.js 16 + React 19 + Better-auth + Drizzle, FastAPI + SQLAlchemy 2.0 + DuckDB/Parquet + Alembic + Redis + S3 + Pyodide `v0.27.4`).

---

## 1. Features to Integrate (High Leverage)

### P0 — Core Workspace & Reliability
- **Real-time Dataset Quality & Drift Checks:** Surface missing-value % spikes, constant columns, high-cardinality IDs, and target leakage warnings inside the EDA view right after profiling finishes.
- **Persistent Notebook Version Diffs:** Side-by-side cell diff when regenerating or AI-healing a `.ipynb` notebook, with one-click rollback to any prior version.
- **One-Click Shareable Report Export:** Export the EDA summary + key charts as a standalone self-contained HTML or PDF report alongside existing `/share/[token]` links.
- **Automated Token Quota & Hard Limits per User/Plan:** Enforce daily/monthly hard caps in FastAPI (`token_service.py`) before calling the LLM instead of only alerting after spikes in the admin console.

### P1 — Data Science & AI Depth
- **Multi-Dataset Joins & Feature Engineering:** Allow linking a second CSV/XLSX in a project and running DuckDB SQL joins directly from chat tool calls.
- **Async Background Training Jobs:** Offload heavy `scikit-learn` baselines/hyperparameter sweeps to a dedicated worker queue (E2B Firecracker or ARQ/Celery worker) with live SSE progress instead of blocking browser Pyodide memory.
- **Model Comparison Leaderboard:** Track CV metrics (RMSE, F1, ROC-AUC, latency) across generated notebooks inside each project.
- **Semantic Hybrid RAG (`pgvector` + BM25):** Fuse the existing 18-file BM25 index with `pgvector` embeddings for domain-specific user dataset notes and saved recipes.
- **Scheduled Admin Digest & Anomaly Webhooks:** Cron-triggered Discord/email summary of signups, cost burn rate, error spikes, and top 5 token consumers.

### P2 — Collaboration & Growth
- **Team Workspaces & RBAC:** Move from single-owner `projects.user_id` scoping to `workspaces` + `workspace_members` (`owner`, `editor`, `viewer`) while keeping strict row-level ownership checks.
- **Inline Comments on Shared Notebooks/EDA:** Threaded annotations on `/share/[token]` for reviewers.
- **Public Template Gallery:** Curated starter projects (churn, forecasting, NLP, tabular regression) that clone in 1 click without hitting LLM quotas.

---

## 2. Features & Code to Remove / Simplify

| Target | Why Remove or Simplify | Impact |
| --- | --- | --- |
| **Old roadmap files** (`roadmap.html`, `new-roadmap.md`) | Duplicated, drifted from the live repo. *(Removed.)* | Single source of truth in `docs/roadmap.md`. |
| **`SmoothScroll` wrapper component** (`components/providers/smooth-scroll.tsx`) | Currently a no-op `<>{children}</>` fragment left over after replacing Lenis with CSS `scroll-behavior`. | Removes dead indirection once imports are dropped. |
| **Subprocess execution mode** (`execution_service.py`) | Local-dev-only risk surface; Pyodide WASM covers browser execution and E2B handles isolated server execution. | Smaller security surface, fewer failure modes. |
| **`@better-auth/cli` dev dependency** | Deprecated upstream (`1.4.21`); pulls in heavy transitive packages (`@prisma/client`, `better-sqlite3`, `msw`, `prebuild-install`, `core-js`) and triggers `ERR_PNPM_IGNORED_BUILDS`. Run via `npx`/`pnpm dlx` on demand instead. | Cleaner lockfile, faster CI installs, fewer deprecation warnings. |
| **Redundant client-side PostHog + Vercel Analytics overlap** | Evaluate whether both `@vercel/analytics` + `@vercel/speed-insights` and `posthog-js` are needed on every route, or keep PostHog for product/replays and drop duplicate pageview tracking. | Lower client JS and fewer network beacons. |
| **Large inline SVG map JSON bloat check** | `features/admin/data/world-paths.json` is imported statically into `WorldGeoMap`; consider lazy-loading via `dynamic()` so it only ships on `/dashboard/admin/analytics`. | Smaller initial JS bundle on other admin pages. |
| **Duplicate `getAdminAuditLogs` uncached calls** | Ensure every read-heavy admin route uses `"use cache"` + `cacheTag` (now done for overview, users, tokens, and audit). | Fewer DB hits during admin browsing. |

---

## 3. pnpm & Dependency Hygiene

### Already Purged in This Pass
Removed **6 unused packages** (**11 packages total** with transitive dependencies) and cleaned up stale markup:

| Package | Section | Reason |
| --- | --- | --- |
| `lenis` | `dependencies` | Replaced by native CSS `scroll-behavior`; only a stale `data-lenis-prevent` attribute remained in `scroll-area.tsx` (also removed). |
| `d3-geo` | `devDependencies` | Only used once to generate `world-paths.json`; zero runtime/build imports. |
| `@types/d3-geo` | `devDependencies` | Types for removed `d3-geo`. |
| `topojson-client` | `devDependencies` | Only used once to generate `world-paths.json`. |
| `@types/topojson-client` | `devDependencies` | Types for removed `topojson-client`. |
| `world-atlas` | `devDependencies` | Only referenced in a comment in `world-geo-map.tsx`. |

### Ongoing Dependency Rules
- Run `pnpm prune` and audit unused packages before every major release.
- Replace `@better-auth/cli` with `pnpm dlx @better-auth/cli` when regenerating auth schemas (clears 5 deprecation warnings and `better-sqlite3` Node engine warnings).
- Use `next/dynamic` for heavy route-only libraries (`rrweb-player`, `WorldGeoMap`, Pyodide loader) so they never enter shared layout chunks.
- Pin Python `requirements.txt` and periodically check for unused packages (e.g., `aiosqlite` if tests move to testcontainers/PostgreSQL parity).

---

## 4. Making API & Page Calls Faster

### Frontend & Next.js 16
- **Client Router Cache (`staleTimes`):** Already enabled (`dynamic: 30`, `static: 180` in `next.config.ts`) so revisiting pages serves instantaneously.
- **Server Query Caching (`"use cache"`):** Keep `cacheTag` + `cacheLife({ stale: 30, revalidate: 60, expire: 300 })` on admin overview, users, tokens, and audit logs, with explicit `revalidateTag` on every mutation.
- **Client In-Memory TTL Cache:** Keep short-TTL caches for visited table filter/sort/search queries (`users-table-client.tsx`) and SWR deduplication on user workspace routes.
- **Code Split Heavy Admin Modules:** Dynamically import `WorldGeoMap` and `rrweb-player` with matching fast shimmer skeletons.
- **Prefetch on Intent:** Keep hover/focus/touch prefetching for sidebar chats and extend to admin table "Inspect" links.

### Backend (FastAPI + PostgreSQL + DuckDB + Redis)
- **Single-Flight Coalescing:** Expand single-flight locks from `/rows` to `/summary`, `/eda`, and JWKS key fetches to prevent thundering herds.
- **HTTP Keep-Alive & Connection Pooling:** Ensure `httpx.AsyncClient` for LLM calls and PostHog queries reuses a single persistent pooled client with tuned timeouts instead of opening new TLS connections.
- **Read-Replica Routing:** Route read-only endpoints (`/projects` GET, `/datasets/*/summary`, `/eda`, `/rows`, `/chat/messages`, admin analytics) to `DATABASE_READ_URL`.
- **Covering & Composite Indexes:**
  - `token_usage_logs (user_id, created_at DESC)` and `(created_at DESC, request_type)`
  - `admin_audit_logs (action, created_at DESC)`
  - `chat_messages (session_id, created_at DESC)`
  - `projects (user_id, updated_at DESC)`
- **Precomputed Rollup Tables / Materialized Views:** Replace live `COUNT(*)` / `SUM(tokens_used)` full scans in admin overview with hourly rollups updated incrementally (or Redis counters flushed in batches).
- **Cursor Pagination Everywhere:** Replace `OFFSET` pagination on `/api/admin/users`, audit logs, and chat history with keyset `(created_at, id)` cursors so page 500 is as fast as page 1.
- **LLM Streaming & Time-to-First-Token (TTFT):**
  - Keep `text/event-stream` excluded from GZip buffering.
  - Trim RAG context aggressively (top-k reranked snippets, not whole guides).
  - Route simple Q&A/formatting to `flash-lite` and reserve larger models for complex code generation/healing.
  - Cache deterministic dataset summary & EDA narrative outputs by `(dataset_hash, schema_version)`.

---

## 5. UI / UX Improvements

- **Fast, Consistent Shimmer Skeletons:** Maintain the `0.9s` GPU-composited `.skeleton-shimmer` across all `loading.tsx` routes and client table/card transitions, matching exact final grid geometry to eliminate CLS.
- **Mobile-First Data Tables:** Follow the `UsersTableClient` pattern (stacked card layout on `< md`, full table on `md+`, horizontally scrollable filter pill bars) on remaining admin tables (`Tokens`, `Audit`, `Errors`, `Replays`) and dataset previews.
- **Keyboard-First Navigation:** Expand `CommandPalette` with quick jumps to recent projects, admin pages, and common dataset actions (Export CSV, Generate Notebook, Toggle Theme).
- **Optimistic UI Updates:** Apply optimistic mutations for project rename, cell edits, pin/archive, and user ban/unban with instant rollback + toast on error.
- **Empty States & First-Run Guidance:** Replace generic empty messages with actionable buttons (e.g., "Load Titanic sample", "Connect PostHog env vars", "Copy migration command").
- **Accessibility & Touch Targets:** Keep interactive controls at `>= 36–40px` on touch viewports, ensure `aria-label` on icon-only buttons, and maintain WCAG contrast in both light and dark themes.
- **Inline Error Recovery:** Show targeted retry buttons with request IDs on failed API calls instead of full-page error states.

---

## 6. System Design for 1M+ Requests

### Target Assumptions (Example Workload)
- **1,000,000 requests/day** (~11.6 RPS avg, **~100–250 RPS peak** with 10–20× burst factor)
- Or **1,000,000 requests/hour** (~278 RPS avg, **~1,500–3,000 RPS peak**)
- Mix: ~65% cached reads/static/API metadata, ~20% dataset DuckDB queries & uploads, ~10% SSE AI chat/streaming, ~5% writes/admin/auth.

### High-Level Architecture

```mermaid
flowchart LR
    U["Users (Web / Mobile)"] --> CDN["Edge CDN + WAF\n(Static, /share, Rate Limit)"]
    CDN --> FE["Next.js 16 Cluster\n(Autoscaled, SSR + RSC)"]
    CDN --> GW["API Gateway / Load Balancer\n(TLS, Request ID, Rate Limit)"]

    GW --> API["FastAPI Stateless Replicas\n(Autoscaled, Async, No State)"]
    API --> REDIS["Redis Cluster\n(Sessions, JWKS, Rate Limits,\nHot EDA/Rows Cache, Single-Flight)"]
    API --> PGB["PgBouncer\n(Transaction Pooling)"]
    PGB --> PGW["PostgreSQL Primary\n(Writes)"]
    PGB --> PGR["PostgreSQL Read Replicas\n(Reads & Admin Analytics)"]

    API --> S3["Object Storage (S3/R2)\n(Parquet, CSV, .ipynb, Presigned URLs)"]
    API --> Q["Job Queue\n(SQS / Redis Streams / Temporal)"]
    Q --> W["Background Workers\n(Profiling, Parquet Convert,\nHourly Rollups, Email/Discord)"]
    W --> S3
    W --> PGW

    API --> LLMGW["LLM Gateway\n(Semaphore, Circuit Breaker,\nFallbacks, Token Budget)"]
    LLMGW --> LLM["LLM Providers"]
    API --> SBX["Isolated Sandbox\n(E2B Firecracker MicroVMs)"]
```

### Scaling Pillars

1. **Edge & Static Offload (Zero Origin Hit)**
   - Serve static JS/CSS/fonts, landing page, `/how-it-works`, and public `/share/[token]` snapshots through CDN with `s-maxage` + `stale-while-revalidate`.
   - Upload and download datasets/notebooks directly via **presigned S3/R2 URLs** so 50 MiB files never stream through FastAPI workers.

2. **Horizontal Stateless Compute**
   - Run multiple FastAPI replicas behind a load balancer with zero in-process state (move rate limits, SSE pub/sub, and caches to Redis).
   - Keep `GET /ready` checking DB + Redis quickly for safe zero-downtime rolling deploys and autoscaling.
   - Run separate **worker pods** for CPU-heavy dataset profiling, Excel→Parquet conversion, and rollup aggregation so API latency stays unaffected.

3. **Database Protection (PgBouncer + Replicas + Partitioning)**
   - Put **PgBouncer** in transaction-pooling mode in front of PostgreSQL so 50+ replicas don't exhaust `max_connections`.
   - Send reads to **PostgreSQL Read Replicas** (`DATABASE_READ_URL`).
   - **Time-partition** append-only high-volume tables (`token_usage_logs`, `admin_audit_logs`) by month and archive old partitions to S3 Parquet.
   - Maintain **hourly rollup tables** for admin KPIs & charts so dashboard loads do tiny O(24) reads instead of scanning millions of rows.

4. **Multi-Tier Caching**
   - **L1 (Browser):** Next.js `staleTimes`, SWR, short-TTL in-memory query caches.
   - **L2 (Edge/CDN):** Public pages, assets, immutable Parquet chunks.
   - **L3 (Redis):** JWKS keys, user session flags (`banned`, `role`), hot project summaries, EDA JSON, single-flight locks, token-bucket rate limits.
   - **L4 (Object Storage):** Immutable DuckDB/Parquet files and rendered notebook artifacts keyed by content hash.

5. **Backpressure, Fault Isolation & Observability**
   - **Global & Per-User Rate Limiting** at edge + Redis (separate buckets for auth, read APIs, DuckDB queries, and expensive LLM calls).
   - **Circuit Breakers & Fallbacks** on LLM providers, PostHog API, and Discord webhooks so a slow third party never piles up connections.
   - **Idempotency Keys** on notebook generation, uploads, and moderation actions to prevent duplicate work on client retries.
   - **Observability:** Structured JSON logs with `request_id`, OpenTelemetry traces across Next.js → FastAPI → DB/Redis/LLM, p50/p95/p99 latency SLOs, and alerts on DB pool saturation, Redis memory, LLM error rate, and cost/hour.

6. **Security at Scale**
   - Strictly enforce `current_user.user_id` (or future `workspace_id`) scoping on every query.
   - Never run untrusted code in API/worker hosts — always isolate in Pyodide WASM or E2B Firecracker microVMs.
   - Keep Dual-ORM schema ownership enforced in CI via `python3 scripts/check_schema_ownership.py`.

---

## 7. Suggested Execution Order

1. **Immediate (Done):** Remove stale roadmaps, purge 6 unused pnpm packages, ship fast shimmer skeletons, responsive admin layouts, mobile user cards, `staleTimes` caching, and cached audit logs.
2. **Next Sprint (P0 Speed & Hygiene — Partially Done):**
   - ✅ Replaced `@better-auth/cli` dev dep with `pnpm dlx @better-auth/cli generate` (dropped 83 transitive packages).
   - ✅ Removed dead `SmoothScroll` component from `page.tsx` and `how-it-works/page.tsx`.
   - ✅ Lazy-loaded `WorldGeoMap` via `next/dynamic` with a shimmer skeleton on `/dashboard/admin/analytics`.
   - ✅ Added `Audit Logs` quick jump to the Admin Command Palette.
   - ✅ Added composite PostgreSQL indexes (`token_usage_logs` and `admin_audit_logs`) via Alembic migration `20261229_0004` (applied to DB: `head`).
   - ✅ Added `DAILY_TOKEN_QUOTA_PER_USER` config (default `2_000_000` tokens / 24h per user; set `0` for unlimited) + `TokenService.get_user_daily_tokens()` / `is_daily_quota_exceeded()` and wired `enforce_daily_token_quota()` (HTTP `429`) into `/chat/message`, `/chat/message/stream`, `/notebook/generate`, and `/notebook/{id}/heal`.
3. **Growth Sprint (P1 Product & Scale — Core Infrastructure Done):**
   - ✅ Keyset cursor pagination `(created_at, id)` on admin users (`getAdminUsers`, `/api/admin/users`, `UsersTableClient`).
   - ✅ Hourly usage rollup table (`hourly_usage_rollups`, migration `20261229_0005` applied to DB) + `rollup_service.py` background aggregation loop.
   - ✅ PgBouncer + PostgreSQL read-replica scale config (`infra/pgbouncer/pgbouncer.ini`, `infra/pgbouncer/userlist.txt.example`, `docker-compose.scale.yml`).
   - ✅ Dataset quality findings & Target Leakage Detective already present in `eda-view.tsx` / `eda-mentor-panels.tsx`.
   - ✅ Notebook version line-level diff viewer (`LineDiffView`) already present in `notebook-viewer.tsx` / `diff-view.tsx`.
4. **Scale Sprint (P2 Collaboration & High Availability):** Monthly partitioning for log tables, multi-dataset DuckDB joins, model comparison leaderboard, team workspaces/RBAC, OpenTelemetry tracing, and load-test gates (k6) in CI.
