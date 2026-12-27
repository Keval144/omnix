# Feature Research & Ceiling Analysis

Honest engineering assessment of **what can dramatically improve Omnix (10x)**, **what requires major infrastructure**, and **the real technical ceiling of the current architecture**.

## Can We Improve the Website by 100x?

**Short answer: No — not honestly within a single web-app repository without changing the product's infrastructure model. We *can* achieve a ~5x–10x perceived quality leap immediately using existing backend data and small additive endpoints.**

Here is the proof of the ceiling:

| Dimension | Current State | What "10x" Looks Like (Feasible Now) | What "100x" Requires (True Ceiling) |
| --- | --- | --- | --- |
| **Landing & First Impression** | Text-only hero, `#` nav links, mismatched SEO metadata, inflated stats | Real product preview, honest copy, 3-step visual flow, sample notebook gallery, fixed anchors | Full interactive live playground running in-browser (Pyodide/WebAssembly or cloud sandbox) + viral community gallery |
| **Data Understanding** | Shows only `"Uploaded"` + filename | **Expose `dataset.summary`** as an interactive schema drawer/table (rows, cols, dtypes, nulls, sample rows, detected ML task) | Live SQL connectors (Snowflake, BigQuery, Postgres), DuckDB-WASM querying multi-GB files, dbt semantic layers |
| **Notebook Experience** | Download-only `.ipynb` | **In-browser `.ipynb` cell viewer** (syntax-highlighted code + markdown + copy cell + version switcher + custom generation prompt) | Full collaborative real-time notebook editor (CRDT/Yjs), reactive cell DAG (Marimo-style), inline Matplotlib/Plotly rendering |
| **Code Execution** | `execution_service.py` exists using local `papermill` (unwired) | **Safe export options**: Download `.ipynb`, Download `.py`, "Copy cell", or "Open in Colab" helper | **Hard security ceiling:** Running arbitrary LLM-generated Python inside the FastAPI container is a Remote Code Execution (RCE) vulnerability. True execution requires isolated microVMs/containers (E2B, Modal, Firecracker, gVisor), resource quotas, timeouts, and network egress blocking. |
| **RAG / Knowledge** | 15 `.txt` files indexed with in-memory BM25 | Expand curated guides (30–50 structured playbooks), show citations in chat, hybrid tag boosting by `problem_type` & `domain` | Persistent vector DB (pgvector / Qdrant) with semantic embeddings + user-uploaded PDFs/docs per project |
| **Project Management** | Max 5 projects, no delete/rename | Add `DELETE /projects/{id}`, `PATCH /projects/{id}`, search/filter, status badges, notebook version history list | Team workspaces, RBAC, free read-only sharing links, GitHub sync, scheduled runs |
| **LLM Quality & Trust** | Single model config (`gemini-3.8-flash`), fallback template | Prompt steering on notebook generation (target column picker, model preference), streaming abort/retry, copy code blocks | Multi-step agentic tool-use loop (plan → write → run in sandbox → read stderr → self-heal → plot) |

### Why Unwired `execution_service.py` Is a Hard Security Ceiling
`backend/services/execution_service.py` runs:
```python
pm.execute_notebook(local_notebook_path, output_path)
```
Directly exposing that as an API route **without sandboxing** would allow prompt-injected or buggy LLM code to:
- Read `.env` secrets (`DATABASE_URL`, `AWS_SECRET_ACCESS_KEY`, `IFLOW_API_KEY`).
- Exhaust backend CPU/RAM and crash the API for all users.
- Access internal network services or delete local files.

**Rule:** Never expose `execute_notebook` publicly until it runs inside an isolated sandbox (e.g., **E2B**, **Modal**, or ephemeral rootless Docker/Firecracker with no network and strict memory/CPU/time limits).

---

## High-Leverage Feature Gap Matrix

| Feature | Julius AI | Deepnote | Hex | Omnix Now | Effort | Impact | Recommendation |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| Project delete / rename | Yes | Yes | Yes | **No** | S | **Critical** | **Do first (P0)** |
| Accurate landing page + working nav + preview | Yes | Yes | Yes | **No** | S | **High** | **Do first (P0)** |
| Dataset schema & sample row preview | Yes | Yes | Yes | **Data exists, hidden** | S | **Very High** | **Do next (P1)** |
| In-browser `.ipynb` viewer + cell copy | N/A | Yes | Yes | **No** | M | **Very High** | **Do next (P1)** |
| Notebook version history UI | Yes | Yes | Yes | **DB has it, UI missing** | S | **Medium** | **Do next (P1)** |
| Target column & goal picker before generation | Partial | No | No | **No** | S | **High** | **Do next (P1)** |
| Multi-line chat input + stop stream + copy | Yes | Yes | Yes | **Partial** | S | **High** | **Do next (P1)** |
| Export `.ipynb` → `.py` script | No | Yes | Yes | **No** | S | **Medium** | **P2** |
| Read-only shareable project/notebook link | Yes | Yes | Yes | **No** | M | **High** | **P2** |
| Sample datasets (1-click try without CSV) | Yes | Yes | Yes | **No** | S | **Very High** | **P1/P2** |
| Sandboxed cloud execution (E2B / Modal) | Yes | Yes | Yes | **Ceiling** | L | **Transformative** | **P3** |
| In-browser Python execution (Pyodide/WASM) | No | No | No | **Ceiling** | L | **High** | **P3** |
| User auth avatar & profile menu | Yes | Yes | Yes | Hardcoded `/pfp.jpg` | XS | **Low** | **P0/P1** |

## The Single Highest-ROI Insight
Almost every "10x" UX improvement below requires **zero new infrastructure**:
1. **Unlock data you already compute:** `dataset_analyzer.py` already extracts `rows`, `columns`, `column_names`, `column_types`, `missing_values`, `sample_rows`, `problem_type`, `domain`, and `complexity`. Render it!
2. **Unlock notebooks you already store:** `notebook_service.py` stores full `.ipynb` JSON (in S3 or Postgres `content`). Return it via `GET /notebook/{id}` and render markdown + code cells right in the UI!
3. **Eliminate friction for new users:** Ship 2–3 built-in sample datasets (e.g., Titanic / Housing / Customer Churn) so visitors can experience Omnix in 1 click without hunting for a CSV.
4. **Fix the 5-project trap:** Add `DELETE` and `PATCH` on `/projects/{project_id}`.
