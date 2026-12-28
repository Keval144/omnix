# Omnix UX, Performance & Concurrency Roadmap (`new-roadmap.md`)

> Principal / design-engineering audit and execution checklist for **Omnix** (`Next.js 16.5.3` + `React 19` + `Pyodide v0.27.4` + `FastAPI` + `SQLAlchemy 2.0` + `PostgreSQL` + `Redis` + `Better Auth`).

## Baseline Metrics (Measured Before Changes)

| Check / Route | Baseline Value |
| --- | --- |
| `python3 scripts/check_schema_ownership.py` | Pass (5 Drizzle-mirror warnings) |
| `cd frontend && pnpm lint` | Pass (144 files, 193ms) |
| `cd backend && pytest -q` | 71 passed, 6 warnings (46.65s) |
| Total JS chunks (`next build`) | 57 chunks, `2,550.6 KB` raw (`185.4 KB raw / 27.9 KB gz` main CSS) |
| Route `/` initial JS | 18 files — `897.3 KB raw / 288.3 KB gz` (+ `349.1 KB raw / 116.2 KB gz` immediate PostHog) |
| Route `/gallery` initial JS | 18 files — `874.1 KB raw / 282.0 KB gz` |
| Route `/how-it-works` initial JS | 18 files — `876.2 KB raw / 281.9 KB gz` |
| Route `/dashboard` initial JS | 23 files — `1,021.0 KB raw / 333.6 KB gz` |
| Route `/dashboard/chat` initial JS | 26 files — `1,457.6 KB raw / 462.3 KB gz` (+ `349.1 KB raw / 116.2 KB gz` immediate PostHog) |
| Top chunk #1 (`posthog-js`) | `349.1 KB raw / 116.2 KB gz` |
| Top chunk #2 (`react-markdown` + `rehype-highlight`) | `318.1 KB raw / 92.2 KB gz` |
| Top chunks #6+#11 (`better-auth` client on `/`) | `153.2 KB raw / 45.1 KB gz` |
| Top chunk #7 (`core-js` / Next.js built-in polyfills) | `110.0 KB raw / 38.7 KB gz` |
| Top chunk #9 (`lenis` + `base-ui`) | `54.4 KB raw / 17.0 KB gz` |

---

## Critical Bug Fix

- [x] **Persist chat widgets across refresh** (`notebook_action`, `preference_update`, `sources`, `project_task_updated`)
  - [x] Added `metadata` (`JSONB`, nullable) column to `chat_messages` model & Alembic migration `20261228_0001`
  - [x] Exposed `metadata` in `ChatMessageResponse` Pydantic schema (with `AliasChoices` for Redis dict cache round-trip)
  - [x] Persisted accumulated `assistant_metadata` in `ChatService._finalize_stream()` (both update and defensive fallback insert)
  - [x] Hydrated `notebookAction`, `preferenceUpdate`, `sources` in `frontend/lib/hooks/use-chat.ts` `normalizeMessage()`
  - [x] Added backend regression test `test_chat_stream_persists_widgets_across_history_reload` (passes!)

---

## Phase 1: Quick Wins (Days 1–7)

- [x] **Fix `--font-sans` / `--font-display` circular CSS variable collision** (`frontend/app/layout.tsx`, `frontend/app/globals.css`) | Impact: Med | Effort: 1h | KPI: Zero font fallback swap, CLS ≤ 0.02
- [x] **Update landing copy mismatch** (`15 curated ML guides` → `18 curated ML guides` in `hero.tsx`) | Impact: Low | Effort: 5m | KPI: Accurate product claim
- [x] **Decouple `authClient.useSession()` from root `PostHogProvider` & idle-defer `posthog-js`** (`posthog-provider.tsx`, `current-user-provider.tsx` in `dashboard/layout.tsx`) | Impact: High | Effort: 0.5d | KPI: `better-auth` eliminated from `/` & `/how-it-works` (`-19.4 KB gz`), 0 `/api/auth/get-session` calls on landing
- [x] **Remove duplicate `authClient.useSession()` in `ChatArea`** via server-seeded `CurrentUserProvider` | Impact: Med | Effort: 2h | KPI: -1 auth session request per workspace load
- [x] **Add evergreen `browserslist` to `frontend/package.json`** | Impact: High | Effort: 1h | KPI: Note — Next.js 16 ships its built-in polyfill chunk (`110.0 KB raw`) independently of `browserslist`
- [x] **Lazy-load `rehype-highlight` on demand** in `markdown-content.tsx` (only when a non-streaming message contains a fenced code block) | Impact: High | Effort: 0.5d | KPI: **`-175.9 KB raw / -48.6 KB gz` (`-10.5%` gz)** on `/dashboard/chat`
- [x] **Remove always-on Lenis rAF loop** in `smooth-scroll.tsx` (use native CSS scroll) | Impact: Med | Effort: 1h | KPI: Zero idle rAF loop on `/` and `/how-it-works`
- [x] **Touch-reachable `ChatMessage` actions & bigger touch targets** (`chat-message.tsx`, `chat-input.tsx`, `app-sidebar.tsx`, `dataset-spreadsheet.tsx` coarse pointer) | Impact: High | Effort: 0.5d | KPI: 100% action reachability on iPad/mobile
- [x] **Fix triple-stacked `pb-[env(safe-area-inset-bottom)]`** across `dashboard/layout.tsx`, `chat-page-view.tsx`, `chat-input.tsx` | Impact: Med | Effort: 1h | KPI: +34–68px usable chat height on iPhone/iPad
- [x] **Composite DB indexes & drop redundant index** via Alembic migration `20261228_0001` (`ix_projects_user_created`, `ix_datasets_project_uploaded`, drop `ix_chat_messages_session_id`) | Impact: Med | Effort: 0.5d | KPI: Faster `/projects` & `/datasets/{id}/summary`, lower write amplification

---

## Phase 2: Core UX Redesign & Frontend Speed (Weeks 2–4)

- [x] **iPad/Tablet Responsive Overhaul**
  - [x] Switched `AppSidebar` to overlay `Sheet` below `1280px` (`xl:`) instead of `768px` (`md:`) so iPad Portrait (`768px`) and Landscape (`1024px`) keep full canvas width
  - [x] Converted `ProjectSidebar` below `1280px` into a slide-over `Sheet` opened from a compact `Info` header button (eliminated stacked accordion & vertical squeeze)
  - [x] Enforced single-row `whitespace-nowrap` workspace header + tabs (no ugly multi-row wrap at 768px/1024px)
  - [x] Gated Split View button to `>= 1280px` (`xl:inline-flex`) so panes never crush to 212px
  - [x] Standardized mobile tab bar ARIA (`div role="tablist"` / `role="tab"` / `aria-selected`)
- [x] **Intent-Based Prefetching Architecture**
  - [x] Hover/focus/touch SWR `preload()` (`project`, `dataset-summary`, `project-notebooks`) on sidebar & dashboard project links (`prefetchProjectWorkspace`)
  - [x] Dynamic chunk preloading for `DatasetInspector`, `EdaView`, and `NotebookViewer` on tab hover/focus + post-idle preload when `hasDataset` and `!saveData`
  - [x] Prefetch `page + 1` rows in `DatasetSpreadsheet` right after current page settles
  - [x] Preconnect `cdn.jsdelivr.net` only on `Notebook` tab hover (never eager-download Pyodide WASM)
- [x] **Layout-matched Skeletons** in `dashboard/layout.tsx`, `dashboard/loading.tsx`, and `dashboard/chat/loading.tsx` + visible retry banner when `useChat` history load fails
- [x] **Consolidated legacy `/dashboard/chat/[id]`** (`chat-bot-client.tsx` removed; `ChatRouteResolver` resolves session/project ID into unified streaming `ChatPageView`)
- [x] **Modularized `dataset-spreadsheet.tsx`** (extracted `spreadsheet-cache.ts` helpers + CSS `content-visibility: auto; contain-intrinsic-size: 28px` row paint virtualization)
- [x] **Block-memoized streaming Markdown** (`splitMarkdownBlocks` + `MemoMarkdownBlock` keeps completed blocks & code fences memoized during SSE streaming)
- [x] **Frictionless Onboarding** (1-click Sample Dataset chips directly in `NewChatModal` and `ProjectForm`; name auto-derived when attaching a file or picking a sample)

---

## Phase 3: Deep Architecture & Polish (Weeks 5+)

- [x] **Scaled dataset executor** (`DATASET_EXECUTOR_WORKERS` env-configurable, defaults to `max(2, min(8, cpu_count))` instead of hard-coded `2`)
  - _Infra follow-up (cloud deployment):_ Move heavy profiling/EDA to a separate Celery/ARQ worker queue + S3 Parquet/DuckDB sidecars for multi-million-row datasets
- [x] **DB pool tuning & read-replica hook** (`DB_POOL_SIZE=10`, `DB_MAX_OVERFLOW=15`, `DB_POOL_TIMEOUT=10` fail-fast + optional `DATABASE_READ_URL` / `get_read_db_session` in `backend/db/session.py`)
  - _Infra follow-up (cloud deployment):_ Provision PgBouncer (transaction pooling) and a Postgres read replica
- [x] **Distributed Redis `_verified_users_cache`** (L2 Redis `omnix:user_ok:{user_id}` TTL 3600s layered over L1 `AsyncSafeCache`)
- [x] **CDN edge caching (`s-maxage=60, stale-while-revalidate=600`) + single-flight coalescing lock** (`run_singleflight` around `get_dataset_eda`; headers upgraded on gallery, shared notebook, shared project, and shared EDA routes)
- [x] **Configurable PostHog edge host** (`NEXT_PUBLIC_POSTHOG_API_HOST`, defaults to `"/ingest"`)
  - _Infra follow-up (cloud deployment):_ Point at a dedicated Cloudflare Worker / analytics subdomain
- [x] **Better Auth `cookieCache` (5m TTL) + SSE heartbeat (`: ping\n\n` every 15s)** in `frontend/lib/auth.ts` and `backend/routers/chat_routes.py`
- [x] **LLM circuit breaker & admission concurrency semaphore** (`_LLMCircuitBreaker` + `LLM_MAX_CONCURRENCY` in `backend/llm/iflow_client.py`)
- [x] **Staging load-test suite ready** (`scripts/load_test_k6.js` with `s-maxage` & p95 latency thresholds)

---

## Guardrails & Budgets

- **Core Web Vitals (p75):** LCP ≤ `2.0s` · INP ≤ `150ms` · CLS ≤ `0.05`
- **Route JS Budgets (CI):** `/` ≤ `180 KB gz` · `/dashboard` ≤ `240 KB gz` · `/dashboard/chat` ≤ `320 KB gz`
- **Lighthouse CI:** Perf ≥ `92` · Accessibility ≥ `95` · Best Practices ≥ `95`
- **Responsive Viewport Matrix:** Assert zero horizontal overflow & header ≤ `64px` at `390×844`, `768×1024`, `1024×768`, `1280×800`, `1440×900`
- **Concurrency Load Gate (`k6`):** 500 concurrent SSE streams + 200 concurrent `/rows` + 50 uploads; 0 DB pool timeouts, p95 `/rows` < `300ms`
- **Schema Check:** `python3 scripts/check_schema_ownership.py` on every PR

## Before vs After Results Log

| Metric | Before | After | Delta |
| --- | ---: | ---: | ---: |
| Total JS chunks (raw) | `2,550.6 KB` (57) | `2,435.6 KB` (55) | **`-115.0 KB` (-4.5%)** |
| Route `/` initial JS | `897.3 KB raw / 288.3 KB gz` | `838.4 KB raw / 268.9 KB gz` | **`-58.9 KB raw / -19.4 KB gz` (-6.7% gz)** |
| Route `/how-it-works` initial JS | `876.2 KB raw / 281.9 KB gz` | `817.2 KB raw / 262.5 KB gz` | **`-59.0 KB raw / -19.4 KB gz` (-6.9% gz)** |
| Route `/dashboard` initial JS | `1,021.0 KB raw / 333.6 KB gz` | `1,023.3 KB raw / 334.2 KB gz` | `+0.6 KB gz` (prefetch + drawer + user ctx) |
| Route `/dashboard/chat` initial JS | `1,457.6 KB raw / 462.3 KB gz` | `1,281.7 KB raw / 413.7 KB gz` | **`-175.9 KB raw / -48.6 KB gz` (-10.5% gz)** |
| Main CSS | `185.4 KB raw / 27.9 KB gz` | `179.9 KB raw / 26.5 KB gz` | **`-5.5 KB raw / -1.4 KB gz` (-5.0% gz)** |
| `better-auth` on `/` & `/how-it-works` | Yes (`153.2 KB raw`) | **Removed** (idle-deferred PostHog + auth ctx) | **Eliminated on landing** |
| `highlight.js` initial chunk on `/dashboard/chat` | Eager (`318.1 KB raw` w/ markdown) | **Split & lazy-loaded** (`169.9 KB raw` on demand) | **`-169.9 KB raw / -47.4 KB gz`** |
| PostHog load timing | Immediate on mount | `requestIdleCallback` (timeout 3.5s) | Off critical path |
| Chat widgets persisted after refresh | No (lost on reload) | **Yes** (`chat_messages.metadata` JSONB) | **Fixed & tested** |
| iPad Portrait (`768px`) workspace width | `480px` | **`~744px`** | **`+264px` (+55%)** |
| iPad Landscape (`1024px`) workspace width | `436px` | **`~996px`** | **`+560px` (+128%)** |
| Backend `pytest` | 71 passed, 6 warnings | **72 passed, 7 warnings** | **+1 new regression test** |
| Frontend `biome check` | Pass (144 files) | **Pass (145 files)** | **0 errors** |
| Schema ownership check | Pass | **Pass** | **Clean** |
