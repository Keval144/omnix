# Omnix Documentation

Central documentation for product strategy, competitive positioning, UI/UX audits, technical architecture, and the future roadmap.

## Contents

| Document | Purpose |
| --- | --- |
| [competitor-analysis.md](./competitor-analysis.md) | Positioning, pricing, and feature matrix vs. Julius AI, Deepnote, Hex, Quadratic, Marimo, Google Colab AI, Datalore, Mito, and ChatGPT Data Analysis |
| [ui-ux-audit.md](./ui-ux-audit.md) | Evidence-backed UI/UX, copy, navigation, accessibility, and design-token audit of the current codebase |
| [feature-research.md](./feature-research.md) | Feature gap analysis, improvement impact tiers, and honest **100x vs. Ceiling Analysis** |
| [roadmap.md](./roadmap.md) | Phased P0 → P3 execution roadmap with effort, impact, and verification criteria |
| [../AGENTS.md](../AGENTS.md) | Root agent & developer onboarding guide explaining the actual monorepo architecture and guardrails |

## Key Findings at a Glance

1. **Product Positioning Mismatch:** `frontend/app/layout.tsx` describes a note-taking AI ("class notes, meetings, and research"), while the hero and backend implement an **AI data-science notebook & dataset analysis platform**.
2. **Broken & Misleading Landing Elements:** Header nav links all point to `#`, `stats.tsx` claims `50+` RAG sources when `backend/knowledge/` has `15`, and `readme.md` still references ChromaDB & Qwen3-235b instead of the actual BM25 index & Gemini endpoint.
3. **Unwired Execution & Missing CRUD:** `backend/services/execution_service.py` (`execute_notebook`) is never called by any router. Projects have no `DELETE` or `PATCH` endpoints, permanently trapping users who hit `MAX_CHATS = 5`.
4. **Biggest UX Leap Without Infra Rewrite:** Adding an **in-browser dataset table preview**, **in-browser `.ipynb` notebook viewer/renderer**, **project delete/rename**, and **honest interactive landing page** transforms Omnix from "chat box + blind download" into a true data workspace — without requiring Kubernetes/GPU sandboxes.

## Maintenance Rules

- Keep claims tied to real code paths (check `backend/` and `frontend/` before updating stats or architecture tables).
- Update [roadmap.md](./roadmap.md) when a P0/P1 item ships.
- Update [../AGENTS.md](../AGENTS.md) whenever routes, ORM models, env vars, or dev commands change.
