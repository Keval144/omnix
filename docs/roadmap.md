# Omnix Next-Gen Roadmap — Features, UI/UX & Infra

> **Fresh reset:** All legacy `P0`–`P7` checklists have been retired and replaced by this strategy-driven roadmap modeled on the **verified-snapshot + cost-cliff + Impact/Differentiation/Effort** methodology from the ML Simulations blueprint.
>
> Interactive version with charts, filters, competitor matrix, cost calculator, and persistent checkboxes: [`docs/roadmap.html`](file:///home/keval144/project/omnix/docs/roadmap.html).

---

## 1. Verified Repo Snapshot (Dec 2026)

| Layer | Current State |
| --- | --- |
| **Frontend** | Next.js **16.5.3** (Turbopack, `cacheComponents`, `partialPrefetching`, `reactCompiler`, `optimizePackageImports`), React **19.2.3**, Tailwind **4**, Biome |
| **Backend** | FastAPI **0.168.5**, Uvicorn **0.58.0**, Pydantic **2.14.4**, Starlette **1.11.2** (`GZipMiddleware`, SSE-safe), SQLAlchemy 2.0 async, Alembic |
| **AI & RAG** | OpenAI-compatible async client (`gemini-3.8-flash` default), structured multi-turn `messages[]`, **18 curated ML guides** (BM25 + optional `pgvector` RRF) |
| **Execution** | Browser-side **Pyodide v0.27.4** WASM sandbox — auto-mounts dataset FS, auto-loads `seaborn`/`scipy`/`joblib`/`statsmodels`/`openpyxl`, Jupyter-style trailing expression output, AI self-heal |
| **Data & EDA** | Spreadsheet viewer with **type-aware per-column filters**, multi-column `AND` chips, exact/regex global search; **in-app theme-aware EDA view** + **public Share EDA** (`/share/[token]?tab=eda`) + Light/Dark HTML export |
| **Chat UX** | Unified floating composer (ChatGPT/Claude/T3 Code style), clean-canvas AI prose, dedicated code block headers, responsive tables, streaming cursor |
| **Known Open Items** | Dataset undo/version snapshots, mobile/tablet sheet controls, automated `axe-core`/Playwright a11y + E2E smoke tests, pre-existing assertion mismatch in `test_p1_notebook_list_detail_and_generation_options` |

---

## 2. How the Attached Blueprint Plans Roadmaps (Applied to Omnix)

The attached `ML Simulations` blueprint wins because it avoids random wishlists and instead anchors every bet to 5 pillars:

1. **Snapshot-first honesty** — Audit actual versions, file counts, and real bottlenecks before planning.
2. **Hard $0 / low-cost economics** — Explicitly model where free tiers hit a cliff (bandwidth, DB pooling, LLM tokens, server compute) and offload work to the browser (`Pyodide`, `localStorage`, Canvas) or $0-egress storage (`Cloudflare R2`).
3. **Impact × Differentiation × Effort scoring** — Score every feature 1–5 so high-ROI, moat-building features surface first.
4. **Competitor gap alignment** — Build the exact intersection competitors *miss* (classical ML + deep EDA + creative educator AI + zero-cost browser execution + portable `.ipynb`/`.py`).
5. **Bite-sized sprint execution** — Ship in focused 1–2 week waves with clear, checkable milestones.

---

## 3. Master Feature, UI/UX & Infra Backlog (20 High-Leverage Bets)

Scored **1–5** on **Impact**, **Differentiation**, and **Effort** (lower effort = faster win).

### Wave 1 — High-ROI Instant Wins (Week 1–2)

| ID | Feature | Pillar | I | D | E | Cost | Why It Moves the Needle |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **O01** | **Ask AI → Deterministic Filter Chips** | Data UX | 5 | 5 | 2 | $0 | Translate plain English (*"show outliers where age > 65 and target missing"*) into visible, reversible `columnFilters` chips in `dataset-spreadsheet.tsx`. |
| **O02** | **Dataset Edit History, Undo/Redo & Revert** | Data UX | 5 | 4 | 2 | $0 | Full undo/redo stack + snapshot history + one-click "Revert to original CSV" so users edit aggressively without fear. |
| **O03** | **Chat Branching, Prompt Editing & Forking** | Chat UX | 5 | 4 | 2 | $0 | T3 Code / Claude / ChatGPT-style edit-last-prompt, regenerate variation, and fork a conversation branch to test rival ML hypotheses. |
| **O04** | **Slash Commands & `@column` Mentions in Composer** | Chat UX | 5 | 5 | 2 | $0 | Type `/eda`, `/leakage`, `/features`, `/notebook` or `@ap_hi` in the composer with instant autocomplete grounded in dataset columns. |
| **O05** | **Fix Pre-existing Test + Add Playwright E2E Smoke** | Infra | 4 | 2 | 1 | $0 | Fix `test_p1_notebook_list_detail_and_generation_options` and add fast CI smoke tests for auth, upload, filters, EDA, and Pyodide run. |

### Wave 2 — Deep ML & Notebook Leap (Weeks 3–5)

| ID | Feature | Pillar | I | D | E | Cost | Why It Moves the Needle |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **O06** | **Visual Model Arena (Side-by-Side Comparison)** | Core ML | 5 | 5 | 3 | $0 | Run 2–4 models (LogReg, RF, XGBoost, SVM) in Pyodide and render a ranked leaderboard, ROC/PR curves, confusion matrices, and "Who Won & Why?". |
| **O07** | **Target Leakage & Bias Detective** | Core ML | 5 | 5 | 2 | $0 | Automated scan flagging near-perfect target correlations, duplicate IDs across splits, temporal lookahead, and subgroup skew right inside the EDA tab. |
| **O08** | **Notebook Cell Drag-Reorder, Insert & Delete** | Notebook | 4 | 3 | 2 | $0 | Turn `notebook-viewer.tsx` from a static viewer into a lightweight IDE with markdown/code cell insertion, reordering, and live autosave. |
| **O09** | **Persistent Pyodide Package & Dataset Cache (IndexedDB)** | Infra | 5 | 4 | 2 | $0 | Cache Pyodide runtime, `seaborn`/`scipy` wheels, and mounted datasets in IndexedDB/Cache API so repeat runs feel instant. |
| **O10** | **Interactive Chart Builder (No-Code EDA Plots)** | Data UX | 5 | 4 | 3 | $0 | Drag/pick X, Y, Hue, and Chart Type (Histogram, Box, Scatter, Bar, Correlation) inside the EDA/Dataset view with instant Python code export. |

### Wave 3 — Education, Creativity & Moat (Weeks 6–8)

| ID | Feature | Pillar | I | D | E | Cost | Why It Moves the Needle |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **O11** | **"Explain Like a Mentor" Interactive Quizzes** | Learning | 4 | 5 | 2 | $0 | Auto-generate 3–5 conceptual checkpoint questions from the user's *actual dataset* (e.g., *"Why is accuracy misleading on your 4% fraud target?"*). |
| **O12** | **Smart "What If?" Feature Simulator** | Core ML | 5 | 5 | 3 | $0 | Sliders for top numeric/categorical features running live inference on the trained Pyodide model to show prediction shifts in real time. |
| **O13** | **Dataset Diff & Before/After Cleaning Report** | Data UX | 4 | 4 | 2 | $0 | Show side-by-side distribution, missingness, and row-count changes before vs. after imputation, outlier clipping, or encoding. |
| **O14** | **Inline Hover Formula & ML Glossary Peeks** | Learning | 4 | 4 | 2 | $0 | Hover terms like `ROC-AUC`, `SHAP`, `Simpson's Paradox`, or `Regularization` inside Chat & EDA to see crisp intuition + mini formula. |
| **O15** | **Mobile & Tablet Responsive Workspace** | UI/UX | 4 | 3 | 2 | $0 | Bottom-sheet controls for column filters, compact notebook action bar, and smooth scroll hints on `dataset-spreadsheet.tsx`. |

### Wave 4 — Infra Scale, Sharing & Ecosystem (Weeks 9–12+)

| ID | Feature | Pillar | I | D | E | Cost | Why It Moves the Needle |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **O16** | **Cloudflare R2 Direct Uploads + Lifecycle Rules** | Infra | 5 | 3 | 2 | $0–low | Zero egress costs for CSV/XLSX/notebook downloads and automatic cleanup of abandoned temp files. |
| **O17** | **Background Job Queue (ARQ / Redis Streams)** | Infra | 4 | 2 | 3 | $0 | Move heavy dataset profiling and AI notebook/EDA generation off HTTP request timeouts with live SSE progress updates. |
| **O18** | **Embeddable EDA & Notebook Widgets (`/embed/[token]`)** | Growth | 4 | 5 | 2 | $0 | Chromeless iframe mode for Notion, blogs, GitHub READMEs, and university courses — drives free organic backlinks. |
| **O19** | **Multi-Model / Bring-Your-Own-Key (BYOK) Selector** | Platform | 4 | 4 | 2 | $0 | Let power users switch between fast (`gemini-flash`), deep reasoning, or their own OpenAI/Anthropic/Groq API key inside the composer. |
| **O20** | **Automated `axe-core` A11y + Performance Budgets** | Infra | 4 | 2 | 1 | $0 | Catch contrast regressions, missing labels, and JS bundle bloat automatically on every PR with Lighthouse/Bundle Analyzer budgets. |

---

## 4. Competitor Gap Summary

| Capability | Omnix (Now) | Omnix (Roadmap) | ChatGPT ADA | Julius AI | Hex | Kaggle | Colab |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Creative Educator AI Chat | ● | ● | ● | ◐ | ◐ | ○ | ◐ |
| Excel-Style Per-Column Filters | ● | ● | ○ | ◐ | ● | ○ | ○ |
| Ask AI → Visible Filter Chips | ○ | ● | ○ | ◐ | ○ | ○ | ○ |
| In-App Theme-Aware EDA + Share | ● | ● | ○ | ◐ | ● | ○ | ○ |
| Zero-Cost Browser Execution (WASM) | ● | ● | ○ | ○ | ○ | ○ | ○ |
| AI Self-Healing Notebook Cells | ● | ● | ◐ | ◐ | ◐ | ○ | ◐ |
| Target Leakage & Bias Detective | ○ | ● | ◐ | ○ | ○ | ○ | ○ |
| Visual Model Arena + What-If Sliders | ○ | ● | ○ | ○ | ◐ | ○ | ○ |
| Portable `.ipynb` + `.py` Export | ● | ● | ● | ◐ | ● | ● | ● |
| Embeddable Public Widgets | ○ | ● | ○ | ○ | ● | ◐ | ○ |
| **Cost to Self-Host / Entry** | **$0–low** | **$0–low** | $240/yr | $240–540/yr | $$$ | Free (cloud) | Free / $120/yr |

---

## 5. Immediate Next 3 Moves

1. **O01 + O04:** Turn the upgraded composer into a superpower with `/slash` commands, `@column` mentions, and **Ask AI → deterministic spreadsheet filter chips**.
2. **O07:** Add the **Target Leakage & Bias Detective** directly inside the new **EDA** tab (high differentiation, zero new infra).
3. **O09:** Cache Pyodide runtime + `seaborn`/`scipy` wheels in **IndexedDB** so every notebook run feels instant.
