# UI / UX Audit

Evidence-backed audit of Omnix's current frontend UI, UX, messaging, navigation, and accessibility. Every finding cites exact files in this repository.

## Executive Summary

| Area | Current Grade | Core Issue |
| --- | --- | --- |
| **Visual Foundation & Design System** | B+ | Strong OKLCH green palette, clean shadcn/Base UI primitives, dark mode support |
| **Landing Page & Conversion** | D | Text-only hero, dead `#` nav links, misleading metadata, inflated stats |
| **Dashboard Workflow** | C | Good layout structure, but no project delete/rename, no search, stuck at 5 projects |
| **Chat & Workspace UX** | C+ | Streaming works well, but single-line input, no dataset preview, no notebook viewer |
| **Accessibility & Polish** | B- | Good `sr-only` labels and semantic buttons, minor contrast/keyboard/copy gaps |

---

## 1. Critical Copy, Trust & Positioning Issues

### 1.1 Messaging Mismatch (SEO / Social Previews vs. Actual Product)
- **File:** `frontend/app/layout.tsx` (lines 23–24, 34, 52) & `frontend/app/page.tsx` (line 19)
- **Problem:** Metadata says *"Omnix turns scattered ideas, class notes, meetings, and research into clean AI-generated notebooks."* That sounds like Notion or NotebookLM, not an ML dataset-to-Jupyter-notebook platform.
- **Impact:** Wrong SEO keywords, confusing link previews on X/LinkedIn/Discord, higher bounce rate.
- **Fix:** Align all metadata and OG descriptions with the actual product (CSV/XLSX dataset analysis, guided ML workflows, reproducible `.ipynb` notebooks).

### 1.2 Inflated / Inaccurate Claims
- **File:** `frontend/features/landing/components/stats.tsx` (lines 5–9)
  - Claims **`50+ Curated RAG Knowledge Sources`**, but `backend/knowledge/` contains **`15` `.txt` files** (using in-memory BM25 in `backend/rag/vector_store.py`, not ChromaDB).
  - Claims **`40+ Executed Notebooks`** and `pricing.tsx` says **`Executable AI Notebooks`**, while `backend/services/execution_service.py` is **not wired to any route**.
- **File:** `readme.md` (line 17)
  - Lists `ChromaDB` and `Qwen3-235b`, whereas `backend/config.py` defaults to `gemini-3.8-flash` and `backend/rag/vector_store.py` uses BM25.
- **Fix:** Use accurate, verifiable claims (e.g., `15 Curated ML Pipeline Guides`, `CSV & Excel Auto-Profiling`, `100% Free & Open Source`) or wire live stats from the backend.

---

## 2. Landing Page & Navigation

### 2.1 Broken Header Navigation Links
- **File:** `frontend/components/layout/header.tsx` (lines 12–16)
  ```ts
  export const navLinks = [
    { label: "Features", href: "#" },
    { label: "Pricing", href: "#" },
    { label: "About", href: "#" },
  ];
  ```
- **Problem:** Every top-bar link points to `#`, and landing sections (`features.tsx`, `pricing.tsx`, `stats.tsx`, `cta.tsx`) have no matching `id` attributes.
- **File:** `frontend/components/layout/footer.tsx` (lines 42–48) — Footer nav links are commented out entirely.
- **Fix:** Add `id="features"`, `id="pricing"`, `id="how-it-works"` to sections and wire real anchor links in header and footer.

### 2.2 Text-Only Hero With Zero Product Proof
- **File:** `frontend/features/landing/components/hero.tsx`
- **Problem:** A visitor never sees what Omnix *looks like* or *produces* above the fold (no interactive preview, no sample `.ipynb` snippet, no before/after CSV → notebook visual). Only a single CTA button ("Get Started").
- **Impact:** Lowest-converting possible SaaS hero pattern.
- **Fix:** Add a split/framed product preview showing a real Omnix workspace mock or interactive sample notebook output, plus a secondary CTA ("See sample notebook" / "How it works").

### 2.3 Weak Feature Copy & Missing "How It Works"
- **File:** `frontend/features/landing/components/features.tsx`
- **Problem:** Features speak negatively ("Zero AI Experience Needed", "No AI Engineer Required") instead of showing concrete outcomes (Auto EDA, Leakage-free sklearn pipelines, Streaming dataset chat, Downloadable `.ipynb`).
- **Fix:** Add a 3-step visual flow (**1. Upload CSV/XLSX → 2. Chat & Explore → 3. Inspect & Export `.ipynb`**) and concrete feature cards.

---

## 3. Dashboard UX

### 3.1 Hard 5-Project Dead End (No Delete / Archive / Rename)
- **Files:** `frontend/features/dashboard/constants.ts` (`MAX_CHATS = 5`), `backend/routers/project_routes.py` (no `DELETE` or `PATCH` endpoints).
- **Problem:** Once a user creates 5 projects, they are permanently locked out of creating new ones with no way to delete, archive, or rename existing projects.
- **Severity:** **Critical / P0 blocker** for returning users.

### 3.2 Missing File Drag-and-Drop & Validation Feedback
- **File:** `frontend/features/dashboard/components/dashboard-view.tsx` & `project-form.tsx`
- **Problem:** Standard file input handling only; users can't see clear upload progress or inline dataset schema preview before submitting.

### 3.3 Missing Project Management Views
- Dashboard only displays `projects.slice(0, 5)` in `recent-chats.tsx`. There is no search/filter, no status badges (`No dataset`, `Ready to generate`, `Notebook ready`), and no quick delete/rename menu.

---

## 4. Chat & Workspace UX

### 4.1 Single-Line Input & Hardcoded Mac Shortcut
- **File:** `frontend/features/chat/components/chat-input.tsx` (lines 35–42)
- **Problem:** Uses `<Input>` (single-line) instead of an auto-resizing `<Textarea>`. Multi-line prompts or pasted code/schemas are painful to edit. Placeholder hardcodes `(Cmd+K to focus)` even for Windows/Linux users.
- **Fix:** Upgrade to auto-growing `<Textarea>` (Enter sends, Shift+Enter newline) and platform-aware shortcut hint (`Ctrl+K` / `⌘K`).

### 4.2 Zero Dataset Preview in Workspace
- **File:** `frontend/features/chat/components/project-sidebar.tsx` (lines 141–158)
- **Problem:** The sidebar only shows a green `"Uploaded"` label and filename. Users cannot inspect row count, column names, types, missing values, or sample rows — **even though `backend/services/dataset_analyzer.py` already computes and stores all of that in `dataset.summary`!**
- **Impact:** Huge missed quick win — the data is already there!

### 4.3 Blind Notebook Download (No In-Browser Preview or Version List)
- **File:** `frontend/features/chat/components/project-sidebar.tsx` (lines 180–212)
- **Problem:** Once generated, the only action is `"Download Notebook"`. Users cannot preview markdown/code cells, copy individual cells, regenerate with custom instructions, or view older versions (even though `notebook_service.py` keeps up to 10 versions).

### 4.4 Chat Actions & Streaming Polish
- **File:** `frontend/features/chat/components/chat-message.tsx`
- **Missing quality-of-life controls:**
  - Copy message button
  - Copy code block button (inside `markdown-content.tsx`)
  - Stop generation button while streaming (SSE abort)
  - Regenerate last answer
  - Error/retry banner on `status: "FAILED"`
- **Minor detail:** Hardcoded `/pfp.jpg` for user avatar instead of Better-auth user avatar/initials.

---

## 5. Design Tokens & Visual Hygiene

- **File:** `frontend/app/globals.css`
  - Notice `--radius: 0.9rem` in `:root` vs. `--radius: 0.5rem` in `.dark`. Switching themes changes component border radius across the entire app! **Easy bug to fix:** unify `--radius` across light and dark modes.
  - `--font-mono: monospace` falls back to browser default system monospace instead of a clean loaded font like `JetBrains Mono` or `Geist Mono` — important for a code/data-science platform.
  - `Syne` display font is loaded in `layout.tsx` (`--font-display`), and `font-display` utility exists, but verify it's used deliberately where it strengthens brand personality (headings vs. body).
