# Omnix Roadmap — Features, UI/UX, Mobile & Infrastructure

> Rebuilt from scratch against the live codebase. Interactive version with filters, charts, mobile checklist, and persistent checkboxes: [roadmap.html](roadmap.html).

---

## 1. Verified Codebase Snapshot

| Layer | Current State |
| --- | --- |
| **Frontend** | Next.js `16.5.3` (App Router, Turbopack), React `19.2.3`, TypeScript 5, Tailwind CSS 4, Biome `2.2.0`, `@base-ui/react` + shadcn v4, SWR |
| **Backend** | FastAPI `0.168.5`, Uvicorn `0.58.0`, SQLAlchemy `2.1.10` (async), Alembic `1.20.1`, Starlette `GZipMiddleware` (SSE-safe) |
| **AI & RAG** | OpenAI-compatible async client (`gemini-3.8-flash` default, `gemini-3.5-flash-lite` chat model, fallback list), 18 curated ML guides (BM25 default, optional `pgvector`) |
| **Execution** | Browser-side **Pyodide `v0.27.4`** WASM (`frontend/lib/pyodide/runner.ts`) with dataset FS mounting, charts, DataFrame/Series tables (`stdout-renderer.tsx`), and AI self-heal. Server-side sandbox defaults to `disabled` (`e2b` / opt-in `subprocess`). |
| **Chat Workspace Size** | **9,949 lines** across 18 files in `frontend/features/chat/components/` — largest: `dataset-spreadsheet.tsx` (1,547), `notebook-viewer.tsx` (1,535), `chat-page-view.tsx` (984), `eda-view.tsx` (747), `chat-input.tsx` (696). |
| **Real Open Debt** | No `100dvh` / `safe-area-inset` handling in main chat components; `frontend/drizzle/schema.ts` still mirrors 5 Alembic-owned tables (`projects`, `datasets`, `notebooks`, `chat_sessions`, `chat_messages`); `backend/alembic/env.py` lacks `include_object` filter; no automated mobile/E2E or `axe-core` suite. |

---

## 2. Prioritization Principles

- **Impact (I), Differentiation (D), Effort (E)** scored `1–5` (lower effort = faster ship).
- **Mobile-first ergonomics** — every workspace tab (Chat, Data, EDA, Notebook) must feel intentional on `360px–390px` phones and `768px` tablets, not squeezed desktop chrome.
- **$0-first economics** — prefer browser compute (`Pyodide`, `IndexedDB`, `localStorage`) before adding paid backend compute or third-party services.

---

## 3. Master Backlog (24 Items Across 4 Waves)

### Wave 1 — Mobile Responsiveness & Core UI/UX Polish

| ID | Item | Pillar | I | D | E | Cost | Target Area & Outcome |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **M01** | **Dynamic Viewport (`dvh`), Safe Areas & Keyboard Handling** | Mobile | 5 | 3 | 1 | $0 | Replace rigid heights with `dvh` + `env(safe-area-inset-*)` in `chat-page-view.tsx`, `chat-input.tsx`, and sheets so iOS/Android virtual keyboards never clip the composer. |
| **M02** | **Mobile Workspace Bottom Tab Bar & Compact Header** | Mobile | 5 | 4 | 2 | $0 | Swap the cramped top `overflow-x-auto` switcher on `< md` for a sticky bottom thumb-zone tab bar (Chat / Data / EDA / Notebook) with `>= 44px` tap targets. |
| **M03** | **Bottom-Sheet Filter & Inspector Drawers on Mobile** | Mobile | 5 | 4 | 2 | $0 | Convert `column-filter-popover.tsx`, `dataset-inspector.tsx`, and `generate-notebook-dialog.tsx` into slide-up `Sheet` drawers on narrow viewports. |
| **M04** | **Touch-Friendly Spreadsheet & Scroll Affordances** | Mobile | 4 | 3 | 2 | $0 | Pin row index/primary column cleanly, add subtle left/right scroll shadows, prevent horizontal body leak, and widen touch targets for sort/filter controls in `dataset-spreadsheet.tsx`. |
| **M05** | **Mobile Notebook Viewer & Rich Output Polish** | Mobile | 4 | 3 | 2 | $0 | Collapse secondary notebook actions into an overflow menu, tighten cell chrome on `< md`, and make charts/tables in `stdout-renderer.tsx` pinch/scroll cleanly. |
| **M06** | **Project Sidebar, Dashboard, Gallery & Share Mobile Pass** | Mobile | 4 | 3 | 1 | $0 | Standardize spacing, truncation, touch-accessible rename/delete menus (no hover-only dead ends on touch), and responsive grids across `/dashboard`, `/gallery`, and `/share/[token]`. |

### Wave 2 — High-Leverage AI, Chat & Data UX

| ID | Item | Pillar | I | D | E | Cost | Target Area & Outcome |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **F01** | **Ask AI → Deterministic Filter Chips** | Data UX | 5 | 5 | 2 | $0 | Turn plain-English requests (*"show rows where age > 65 and target is missing"*) into visible, reversible `columnFilters` chips in `dataset-spreadsheet.tsx`. |
| **F02** | **Slash Commands & `@column` Mentions in Composer** | Chat UX | 5 | 5 | 2 | $0 | Add `/eda`, `/leakage`, `/features`, `/notebook`, and `@column_name` autocomplete in `chat-input.tsx` grounded in the active dataset schema. |
| **F03** | **Dataset Edit History, Undo/Redo & Original Revert** | Data UX | 5 | 4 | 2 | $0 | Full undo/redo stack for cell edits and row changes plus a one-click revert to the original uploaded CSV/XLSX. |
| **F04** | **Chat Prompt Editing, Regenerate & Branching** | Chat UX | 5 | 4 | 2 | $0 | Edit the last user prompt, regenerate alternatives, and fork a conversation branch to test competing ML hypotheses. |
| **F05** | **Before / After Cleaning Diff Report** | Data UX | 4 | 4 | 2 | $0 | Extend `diff-view.tsx` to compare missingness, row counts, and distributions before vs. after cleaning steps. |
| **F06** | **Keyboard Shortcuts & Command Palette Workspace Actions** | UI/UX | 3 | 3 | 1 | $0 | Add `Cmd/Ctrl+K` actions for switching tabs, opening filters, running cells, downloading `.ipynb`/`.py`, and toggling theme. |

### Wave 3 — ML Depth, Notebooks & Guided Learning

| ID | Item | Pillar | I | D | E | Cost | Target Area & Outcome |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **L01** | **Target Leakage & Bias Detective** | Core ML | 5 | 5 | 2 | $0 | Flag near-perfect target correlations, duplicate IDs, temporal lookahead, and subgroup skew inside `eda-view.tsx`. |
| **L02** | **Visual Model Arena (Side-by-Side Comparison)** | Core ML | 5 | 5 | 3 | $0 | Run 2–4 models (LogReg, RF, Gradient Boosting, SVM) in Pyodide and render a ranked leaderboard, ROC/PR curves, and confusion matrices. |
| **L03** | **Notebook Cell Insert, Delete & Drag-Reorder** | Notebook | 4 | 3 | 2 | $0 | Turn `notebook-viewer.tsx` into a lightweight editor with markdown/code cell creation, reordering, and live autosave. |
| **L04** | **Interactive Chart Builder (No-Code EDA Plots)** | Data UX | 5 | 4 | 3 | $0 | Pick X, Y, Hue, and Chart Type (Histogram, Box, Scatter, Bar, Heatmap) with one-click copy/export to Python. |
| **L05** | **"What If?" Feature Simulator** | Core ML | 5 | 5 | 3 | $0 | Sliders and dropdowns for top features running live inference on the trained Pyodide model. |
| **L06** | **Inline ML Glossary & Formula Peeks** | Learning | 4 | 4 | 2 | $0 | Hover/tap terms (`ROC-AUC`, `SHAP`, `Data Leakage`, `Regularization`) inside Chat & EDA for concise intuition and mini formulas. |

### Wave 4 — Performance, Maintainability, Infra & Growth

| ID | Item | Pillar | I | D | E | Cost | Target Area & Outcome |
| --- | --- | --- | :-: | :-: | :-: | :-: | --- |
| **I01** | **Persistent Pyodide Runtime & Dataset Cache (IndexedDB)** | Perf | 5 | 4 | 2 | $0 | Cache Pyodide runtime, wheels (`seaborn`, `scipy`, `joblib`), and mounted datasets so repeat runs feel instant. |
| **I02** | **Decompose Large Chat Components** | DX | 4 | 2 | 2 | $0 | Split `dataset-spreadsheet.tsx` (1,547 lines) and `notebook-viewer.tsx` (1,535 lines) into focused sub-modules (toolbar, cells, modals, hooks) for faster reviews and fewer regressions. |
| **I03** | **Clean Up Dual-ORM Schema Boundaries** | Infra | 4 | 2 | 1 | $0 | Remove mirrored Alembic-owned table definitions from `frontend/drizzle/schema.ts` and add an `include_object` filter in `backend/alembic/env.py` so `check_schema_ownership.py --strict` passes with zero warnings. |
| **I04** | **Playwright E2E + Mobile Viewport + `axe-core` Checks** | QA | 5 | 3 | 2 | $0 | Automate smoke flows on desktop (`1440×900`) and mobile (`390×844`): auth, upload/sample, filters, EDA, Pyodide cell run, and accessibility contrast/labels. |
| **I05** | **Cloudflare R2 Direct Uploads + Lifecycle Rules** | Infra | 5 | 3 | 2 | $0–low | Zero egress costs for CSV/XLSX/notebook downloads and automatic cleanup of orphaned temp uploads. |
| **I06** | **Embeddable Public Widgets & BYOK Model Selector** | Growth | 4 | 5 | 3 | $0 | Chromeless `/embed/[token]` iframe mode for Notion/READMEs/courses, plus optional Bring-Your-Own-Key model selector in the composer. |

---

## 4. Mobile Responsiveness Acceptance Matrix

| Viewport | Device Class | Must Pass |
| --- | --- | --- |
| `360×800` | Compact Android | Zero horizontal page overflow; readable prose & code blocks; bottom tab bar reachable with thumb; modals fit cleanly without clipping. |
| `390×844` | Modern iPhone | `dvh` + `safe-area-inset-bottom` respected; virtual keyboard keeps composer and send button visible; touch-accessible project rename/delete actions (no hover-only menus). |
| `768×1024` | Tablet Portrait | Side-by-side layout collapses gracefully; filter & inspector sheets open smoothly; spreadsheet columns and notebook outputs scroll inside their own containers. |
| `1024px+` | Desktop / Laptop | Full multi-panel workspace with keyboard shortcuts, hover actions, and fast switching between Chat, Data, EDA, and Notebook. |

---

## 5. UI/UX Design Standards Across Waves

- **Touch targets:** Minimum `44×44px` on interactive mobile controls; no tiny hover-only icon buttons.
- **Loading & empty states:** Purpose-built skeletons and clear recovery CTAs for slow network, Pyodide warmup, and failed profiling states.
- **Theme parity:** Every new table, chart, popover, and sheet must read cleanly in both light and dark mode using existing Tailwind/shadcn tokens.
- **Motion discipline:** Respect `prefers-reduced-motion`; keep drawer, tab, and streaming transitions crisp and snappy.

---

## 6. Recommended Next 3 Moves

1. **Ship M01 + M02 + M06:** Fix `dvh`/safe-area insets, add the mobile bottom tab bar, and eliminate hover-only actions on touch devices.
2. **Ship M03 + M04 + M05:** Convert popovers/dialogs to mobile sheets and polish spreadsheet + notebook + `stdout-renderer.tsx` touch ergonomics.
3. **Ship F01 + F02 + I03:** Add Ask AI → filter chips, `/slash` + `@column` composer autocomplete, and make `check_schema_ownership.py --strict` pass cleanly.
