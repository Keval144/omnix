# Omnix Product & Engineering Roadmap

A pragmatic, ROI-ordered roadmap prioritizing high-impact improvements that work within the current stack before taking on sandboxed compute infrastructure.

---

## P0 — Fix Trust, Blockers & Dead Ends (1–2 Days)

Goal: Stop losing users to broken nav, inaccurate copy, and the 5-project dead end.

- [x] **Fix landing page SEO & messaging mismatch** (`frontend/app/layout.tsx`, `frontend/app/page.tsx`) — Describe the real AI data-science & ML notebook platform, not note-taking.
- [x] **Fix header & footer navigation** (`frontend/components/layout/header.tsx`, `footer.tsx`) — Add real section IDs (`#features`, `#pricing`, `#how-it-works`) and uncomment/curate footer links.
- [x] **Make stats & README honest** (`stats.tsx`, `pricing.tsx`, `readme.md`) — Replace `50+ RAG sources` with accurate counts (`15 curated ML guides`) and update `readme.md` to reflect BM25 + Gemini instead of ChromaDB + Qwen3-235b.
- [x] **Unify theme border radius & monospace font** (`frontend/app/globals.css`) — Match `--radius` across `:root` and `.dark`; load a crisp monospace font (`JetBrains Mono` or `Geist Mono`) for code blocks.
- [x] **Add Project Delete & Rename** (`backend/routers/project_routes.py`, `backend/services/project_service.py`, `frontend/features/dashboard/`) — Users hitting the project limit (raised to `MAX_CHATS = 10`) can manage, rename, and remove projects.
- [x] **Remove misleading avatar fallback** (`chat-message.tsx`) — Use authenticated user's image/initials instead of hardcoded `/pfp.jpg`.
- [x] **JSON-encode SSE stream deltas** (`backend/services/chat_service.py`, `frontend/lib/hooks/use-chat.ts`) — Emit `data: {"type":"delta","text":"..."}` instead of raw `data: {chunk}` so Markdown `\n\n` breaks never drop lines or collide with JSON metadata parsing.
- [x] **Harden `create_message_stream` idempotency, locking & token billing** (`backend/services/chat_service.py`) — Check `client_message_id` before insert, allocate `seq_num` atomically via `UPDATE ... RETURNING` (or `FOR UPDATE`), and bill actual consumed tokens on error/cancel.
- [x] **Fix JWKS fallback, refresh lock & email collision** (`backend/utils/auth.py`) — Use `settings.resolved_jwks_url` instead of raw `better_auth_jwks_url`, guard JWKS refresh with `asyncio.Lock` + refresh on unknown `kid`, and avoid shared `DEV_USER_EMAIL` fallback.
- [x] **Wire per-user rate limiter & LLM error classifier** (`backend/utils/rate_limiter.py`, `backend/utils/error_handlers.py`, `backend/routers/`) — Throttle `/chat/message*`, `/notebook/generate`, and `/datasets/*` per `user_id` (Redis-backed, fixing `cost = max(1, rate // per)` bug) and return accurate 429/401/504 statuses instead of generic 502.

---

## P1 — The 10x Workspace Leap (1–2 Weeks)

Goal: Turn Omnix from "chat box + blind download" into a visual, trustworthy data-science workspace **with zero new infra**.

- [x] **Dataset Inspector Drawer / Tab** — Render the already-computed `dataset.summary` (`rows`, `columns`, `column_types`, `missing_values`, `sample_rows`, `problem_type`, `domain`, `complexity`) inside the chat workspace sidebar/drawer.
- [x] **In-Browser Notebook Viewer** — Add `GET /notebook/{notebook_id}` (and list endpoint `GET /notebook/project/{project_id}`) and render `.ipynb` markdown + syntax-highlighted code cells with one-click copy per cell.
- [x] **Notebook Version History UI** — Surface the up to 10 stored versions per project so users can compare or re-download older generations.
- [x] **Target Column & Generation Options** — Let users pick the target column, problem type override, and optional instructions before generating a notebook (instead of blindly guessing `df.columns[-1]`).
- [x] **Chat UX Polish** — Auto-growing `<Textarea>`, platform-aware shortcut hint (`Ctrl+K` / `⌘K`), Stop Generation (AbortController), Copy Message / Copy Code Block buttons, and Retry on error.
- [x] **Landing Page Upgrade** — Add a framed product preview / sample notebook showcase in the hero and a 3-step visual workflow (*Upload → Chat → Inspect & Export*).
- [x] **1-Click Sample Datasets** — Seed 2–3 public datasets (e.g., Titanic, Housing Prices, Customer Churn) so new users hit the "aha!" moment without uploading a file first.
- [x] **Eliminate SSE streaming render churn** (`use-chat.ts`, `chat-message.tsx`, `markdown-content.tsx`, `chat-area.tsx`) — Batch token flushes with `requestAnimationFrame`, hoist `authClient.useSession()` out of `<ChatMessage>`, hide the duplicate "Thinking" spinner once tokens arrive, defer `rehypeHighlight` until stream completion, and cancel stale history loads with `AbortController`.
- [x] **Respect DB `sslmode` & tune connection pools** (`backend/db/session.py`, `backend/constants.py`, `frontend/lib/db.ts`) — Stop stripping `sslmode` / hardcoding `ssl=True` so local Docker Postgres works cleanly; size SQLAlchemy and Drizzle pools conservatively for PgBouncer/serverless scaling.
- [x] **Fix Redis cache dead writes & duplicate invalidation** (`backend/routers/chat_routes.py`, `backend/utils/chat_cache.py`) — Read from session cache in `GET /chat/messages` (or remove dead writes), deduplicate double `invalidate_chat_cache` calls in `POST /chat/message`, and replace fixed `(10, 20, 50, 100)` invalidation with a session version key.
- [x] **Atomic token accounting & provider usage** (`backend/models/token.py`, `backend/services/token_service.py`, `backend/llm/iflow_client.py`) — Add `UNIQUE(user_id, project_id)` + `ON CONFLICT DO UPDATE` upsert; read provider-reported `usage` (with `stream_options.include_usage`) instead of running `tiktoken` (`cl100k_base`) on the event loop.
- [x] **Offload sync sample-dataset I/O & redirect S3 downloads** (`backend/services/dataset_service.py`, `backend/routers/dataset_routes.py`, `backend/routers/notebook_routes.py`) — Move `read_bytes()`/`open()` into `asyncio.to_thread` and prefer redirecting to presigned S3 URLs instead of proxying up to 50 MiB files through FastAPI.

---

## P2 — Growth, Sharing & Power-User Export (2–4 Weeks)

Goal: Enable sharing, better code portability, and cleaner knowledge quality.

- [x] **Read-only Share Links** — Publicly viewable link for a generated notebook + dataset summary (read-only, revocable) to drive organic sharing.
- [x] **Export as `.py` Script** — Convert generated `.ipynb` cells into a clean, runnable Python script alongside `.ipynb`.
- [x] **Knowledge Base Expansion & Citations** — Expanded `backend/knowledge/` from 15 → 18 guides, added metadata tag boosting for BM25 retrieval, and emitted guide citations over SSE.
- [x] **Dashboard Search, Filter & Status Badges** — Filter projects by dataset/notebook status with search & pagination.
- [x] **Single Source of Truth for DB Schema** — Documented schema ownership in `docs/db-schema-ownership.md` and added `scripts/check_schema_ownership.py`.
- [x] **Structured multi-turn `messages[]` & token budget enforcement** (`backend/prompts/chat_prompts.py`, `backend/llm/iflow_client.py`) — Sends structured `{"role": "user"|"assistant", "content": "..."}` turns within `MAX_CONTEXT_TOKENS = 4000`, with parameterized `temperature` (`0.0` for notebooks, `0.4` for chat).
- [x] **Observability, `/ready` check & stuck-dataset recovery** (`backend/main.py`) — Added `/ready` verifying DB/Redis connectivity, optional JSON logs (`LOG_FORMAT=json`) with `X-Request-ID`, and startup recovery for datasets left in `processing`.
- [x] **Dependency pinning & UI primitive consolidation** (`backend/requirements.txt`) — Pinned backend versions and removed unused `papermill` from `requirements.txt`. (Migrating the last 2 Radix primitives to `@base-ui/react` left as follow-up.)
- [x] **Reuse sync HTTP client on retries** (`backend/llm/iflow_client.py`) — Moved `httpx.Client` outside the retry loop in `IFlowClient.generate()`.

---

## P3 — Breaking the Execution Ceiling (1–2+ Months)

Goal: Safely unlock true notebook execution and agentic data science.

- [x] **Sandboxed Execution (Option A — Pyodide WebAssembly in browser):** Zero backend RCE risk, zero GPU cost; executes `numpy` / `pandas` / `scikit-learn` / `matplotlib` cells right inside the browser (`frontend/lib/pyodide/runner.ts`).
- [x] **Self-Healing Notebook Loop** — Execute generated notebook cells inside Pyodide → capture tracebacks → call `POST /notebook/{id}/heal` → patch and re-run (manual "Fix with AI" or Auto-heal toggle, up to 2 retries).
- [x] **Inline Charts & Metrics Dashboard** — Renders stdout/stderr, inline `matplotlib` PNG charts, and extracted metrics (`Accuracy`, `R²`, `RMSE`, `MAE`, `F1`, `ROC-AUC`) in the browser viewer.
- [x] **Semantic Vector Search (Optional)** — Added optional `pgvector` semantic search adapter (`backend/rag/pgvector_store.py`) with Reciprocal Rank Fusion (RRF) fallback to BM25, gated by `PGVECTOR_ENABLED`.

---

## P4 — Interactive Depth, Versioning & Public Gallery

Goal: Turn the workspace from single-pass generation into a versioned, editable, and discoverable ML environment.

- [x] **Notebook Diff & Heal Preview** — Side-by-side line diff (`diff-view.tsx`) between notebook versions (`vN` vs `vN-1`) and before/after diffs when **Fix with AI** patches a failing cell.
- [ ] **Dataset Snapshots & Versioning** — Track edits made in `dataset-spreadsheet.tsx` with undo/redo, edit history, and a "Revert to original CSV" action.
- [x] **Editable Notebook Cells & Re-run** — Edit Python cells inline inside `notebook-viewer.tsx` (Ctrl/⌘+Enter to save & run, Esc to cancel) and re-execute in Pyodide.
- [x] **One-Click "Open in Colab" & EDA Report Export** — Download & open Google Colab, plus export a standalone HTML/print-to-PDF EDA & metrics report (`frontend/lib/reports/eda-report.ts`).
- [x] **Public Notebook Gallery (`/gallery`)** — Opt-in showcase backed by `GET /notebook/gallery` + curated starter pipelines (`frontend/app/gallery/page.tsx`).

---

## P5 — UI / UX Polish

Goal: Improve workspace ergonomics, responsiveness, and design-system consistency.

- [x] **Global Command Palette (`⌘K` / `Ctrl+K`)** — Navigate between Dashboard, Gallery, How It Works, Home, or toggle dark mode (`frontend/components/common/command-palette.tsx`).
- [x] **Resizable Split-Pane Workspace** — Draggable divider between Chat and Dataset/Notebook panes inside `chat-page-view.tsx`.
- [x] **First-Run Guided Checklist** — Lightweight progress strip in new projects (`onboarding-checklist.tsx`).
- [ ] **Mobile & Tablet Pass** — Dedicated compact layouts for `dataset-spreadsheet.tsx` and `notebook-viewer.tsx` (horizontal scroll hints, bottom-sheet controls).
- [x] **Consolidate Remaining Radix Primitives** — Migrated `dropdown-menu.tsx` and `scroll-area.tsx` to `@base-ui/react` and removed `radix-ui` / `@radix-ui/react-scroll-area` from `frontend/package.json`.

---

## P6 — Accessibility (WCAG 2.2 AA)

Goal: Ensure full keyboard operability, screen-reader clarity, and verified contrast across every route.

- [x] **Skip-to-Content Link & Landmarks** — Added keyboard-accessible skip link in `layout.tsx`, `prefers-reduced-motion` support in `globals.css` & `smooth-scroll.tsx`, and `#main-content` landmarks.
- [x] **Live Regions for Streaming & Execution** — Added `role="log"` / `aria-live="polite"` in `chat-area.tsx` and Pyodide run/heal announcements in `notebook-viewer.tsx`.
- [x] **Full Keyboard Grid & Notebook Navigation** — Arrow-key traversal in `dataset-spreadsheet.tsx` and keyboard shortcuts (`Ctrl/⌘+Enter`, `Esc`) in `notebook-viewer.tsx`.
- [x] **Chart Accessibility** — Added descriptive `alt` text and expandable `<details>` text fallback for inline Matplotlib PNG outputs.
- [ ] **Contrast & Automated Checks** — Verify OKLCH green text/badges in both light and dark modes (`≥ 4.5:1`), plus add an `axe-core` / Playwright smoke check.

---

## P7 — Observability, Security & Developer Experience

Goal: Make Omnix easier to measure, harden, and run locally by contributors.

- [x] **Product Analytics & Error Monitoring** — Integrated **PostHog** (`posthog-js`, `posthog-provider.tsx`, `lib/analytics.ts`) with user identification and funnel events (`dataset_uploaded`, `sample_dataset_loaded`, `notebook_generated`, `notebook_run_pyodide`, `notebook_cell_healed`, `notebook_shared`, `notebook_exported_py`, `eda_report_exported`). Set `NEXT_PUBLIC_POSTHOG_KEY` to enable.
- [x] **Security & Privacy Polish** — Added security headers (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`) in `next.config.ts`.
- [x] **One-Command Local Dev & Docs** — Added `.github/ISSUE_TEMPLATE/bug_report.md` and `CONTRIBUTING.md`.

---

## Success Metrics to Track

| Phase | Metric | Target Direction |
| --- | --- | --- |
| P0 | Landing → Sign-up conversion | Up (accurate messaging + working nav + preview) |
| P0 | Returning users blocked at 5 projects | `0` (delete/rename unblocks) |
| P1 | Time to first notebook generated | Under 60 seconds (via sample datasets) |
| P1 | % of generated notebooks viewed in-browser | >70% |
| P2 | Share link creation & referral sign-ups | Track baseline → iterate |
| P3 | % of generated notebooks executing with zero errors | >90% |
