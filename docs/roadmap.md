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

---

## P1 — The 10x Workspace Leap (1–2 Weeks)

Goal: Turn Omnix from "chat box + blind download" into a visual, trustworthy data-science workspace **with zero new infra**.

- [ ] **Dataset Inspector Drawer / Tab** — Render the already-computed `dataset.summary` (`rows`, `columns`, `column_types`, `missing_values`, `sample_rows`, `problem_type`, `domain`, `complexity`) inside the chat workspace sidebar/drawer.
- [ ] **In-Browser Notebook Viewer** — Add `GET /notebook/{notebook_id}` (and list endpoint `GET /notebook/project/{project_id}`) and render `.ipynb` markdown + syntax-highlighted code cells with one-click copy per cell.
- [ ] **Notebook Version History UI** — Surface the up to 10 stored versions per project so users can compare or re-download older generations.
- [ ] **Target Column & Generation Options** — Let users pick the target column, problem type override, and optional instructions before generating a notebook (instead of blindly guessing `df.columns[-1]`).
- [ ] **Chat UX Polish** — Auto-growing `<Textarea>`, platform-aware shortcut hint (`Ctrl+K` / `⌘K`), Stop Generation (AbortController), Copy Message / Copy Code Block buttons, and Retry on error.
- [ ] **Landing Page Upgrade** — Add a framed product preview / sample notebook showcase in the hero and a 3-step visual workflow (*Upload → Chat → Inspect & Export*).
- [ ] **1-Click Sample Datasets** — Seed 2–3 public datasets (e.g., Titanic, Housing Prices, Customer Churn) so new users hit the "aha!" moment without uploading a file first.

---

## P2 — Growth, Sharing & Power-User Export (2–4 Weeks)

Goal: Enable sharing, better code portability, and cleaner knowledge quality.

- [ ] **Read-only Share Links** — Publicly viewable link for a generated notebook + dataset summary (read-only, revocable) to drive organic sharing.
- [ ] **Export as `.py` Script** — Convert generated `.ipynb` cells into a clean, runnable Python script alongside `.ipynb`.
- [ ] **Knowledge Base Expansion & Citations** — Expand `backend/knowledge/` beyond 15 guides, add metadata tags for better BM25 retrieval, and show which ML guides informed an answer.
- [ ] **Dashboard Search, Filter & Status Badges** — Filter projects by dataset/notebook status; replace raw truncation with proper pagination.
- [ ] **Single Source of Truth for DB Schema** — Document and enforce schema ownership between Drizzle (auth tables) and Alembic (app tables) with CI checks to prevent drift.

---

## P3 — Breaking the Execution Ceiling (1–2+ Months)

Goal: Safely unlock true notebook execution and agentic data science.

- [ ] **Sandboxed Execution (Choose One):**
  - **Option A — Pyodide (WebAssembly in browser):** Zero backend RCE risk, zero GPU cost, great for small CSVs (<20 MB), `pandas` / `scikit-learn` / `matplotlib`.
  - **Option B — Isolated Cloud Sandbox (E2B / Modal):** Full Python ML ecosystem, runs generated notebooks safely with hard timeouts, memory caps, and no secret access.
- [ ] **Self-Healing Notebook Loop** — Execute generated notebook inside the sandbox → capture cell errors → feed traceback to LLM → patch and re-run until clean.
- [ ] **Inline Charts & Metrics Dashboard** — Persist rendered PNG/SVG/Plotly outputs from executed cells directly in the browser viewer.
- [ ] **Semantic Vector Search (Optional)** — Migrate from in-memory BM25 to `pgvector` inside the existing PostgreSQL database if/when users upload custom documents per project.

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
