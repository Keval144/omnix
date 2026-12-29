"""Structured chat tools, persistent notebook preferences, and action card helpers.

Allows the Omnix chat LLM to autonomously invoke safe server-side tools:
- ``query_dataset``: Run safe structured filters, counts, missing checks, and summaries on the dataset.
- ``run_dataset_experiment``: Run deterministic ML checks on the uploaded dataset.
- ``save_notebook_preference``: Remember user choices for future notebook versions
  (e.g., "Do not include testing section", "Use XGBoost", "Skip SMOTE").
- ``propose_notebook_generation``: Emit an inline chat action card proposing to
  generate the next notebook version (v2, v3, ...) with remembered instructions pre-filled.
"""

from __future__ import annotations

import logging
import re
from typing import Any

logger = logging.getLogger(__name__)

MAX_PREFERENCES = 20
MAX_PREFERENCE_LEN = 240
PREFERENCES_METADATA_KEY = "notebook_preferences"

CHAT_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "run_sql_query",
            "description": (
                "Execute a read-only DuckDB SELECT/WITH SQL query directly against the user's dataset "
                "(table name is always `data`). Prefer this whenever the question requires compound logic "
                "(AND/OR groups), column-vs-column comparisons (e.g. ap_hi < ap_lo), arithmetic/unit conversions "
                "(e.g. age / 365.25), GROUP BY, correlations, quantiles/IQR outliers, exact duplicates, "
                "or domain-validity checks like 'how many ages are illegal/invalid?'."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "sql": {
                        "type": "string",
                        "description": "Single read-only DuckDB SELECT or WITH query reading from table `data`.",
                    },
                    "label": {
                        "type": "string",
                        "description": "Short human-readable label for the check (e.g., 'Invalid age rows (< 0 or > 120 yrs)').",
                    },
                    "pandas_code": {
                        "type": "string",
                        "description": "Concise equivalent pandas snippet for the user to inspect or copy.",
                    },
                },
                "required": ["sql"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "query_dataset",
            "description": (
                "Run safe, deterministic filter/count/summary/missing/value_counts/sample queries directly "
                "on the user's uploaded dataset. Call this whenever the user asks a factual question about "
                "rows, ranges, invalid values, outliers, counts, missing values, unique counts, value_counts, "
                "or pastes a pandas filter like df[(df['age'] < 10957) | (df['age'] > 43830)] expecting the "
                "actual output instead of code."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "operation": {
                        "type": "string",
                        "enum": ["count", "summary", "value_counts", "missing", "sample", "nunique"],
                        "description": "What to compute over the matching rows.",
                    },
                    "column": {
                        "type": "string",
                        "description": "Optional target column name for summary, value_counts, missing, or nunique.",
                    },
                    "filters": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "column": {"type": "string"},
                                "op": {
                                    "type": "string",
                                    "enum": ["lt", "lte", "gt", "gte", "eq", "neq", "contains", "isnull", "notnull"],
                                },
                                "value": {
                                    "description": "Threshold or value to compare against (omit for isnull/notnull).",
                                },
                            },
                            "required": ["column", "op"],
                        },
                        "description": "Optional structured filter conditions.",
                    },
                    "logic": {
                        "type": "string",
                        "enum": ["and", "or"],
                        "description": "How to combine multiple filters ('and' or 'or'). Default 'and'.",
                    },
                    "top_n": {
                        "type": "integer",
                        "description": "Limit for value_counts or sample rows (default 10).",
                    },
                },
                "required": ["operation"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_dataset_experiment",
            "description": (
                "Run real, deterministic ML experiments directly on the user's uploaded dataset. "
                "Call this whenever the user asks to test SMOTE, check class imbalance, compare models "
                "(e.g., XGBoost vs Logistic Regression / Random Forest), or check whether the model is biased."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "experiments": {
                        "type": "array",
                        "items": {
                            "type": "string",
                            "enum": ["class_balance", "smote_test", "model_comparison", "bias_audit"],
                        },
                        "description": "Which checks to execute on the dataset.",
                    },
                },
                "required": ["experiments"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "save_notebook_preference",
            "description": (
                "Persist ANY project-specific memory, goal, requirement, constraint, or preference for this project "
                "and future notebook versions (v2, v3, ...). Call this when the user asks to remember, add, include, "
                "exclude, or prioritize something (e.g., 'I don't want testing in v3', 'use XGBoost', 'add BMI feature', "
                "'prioritize recall over precision', 'remember this is for a screening app', 'include SHAP plots')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "preference": {
                        "type": "string",
                        "description": "Short, clear rule/fact/requirement to remember for this project (max 240 chars).",
                    },
                },
                "required": ["preference"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "remove_notebook_preference",
            "description": (
                "Remove a previously saved project preference or memory when the user reverses a decision "
                "(e.g., 'forget skipping testing', 'add testing back in', 'remove the SMOTE rule')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "match": {
                        "type": "string",
                        "description": "Phrase or keyword matching the saved preference to remove.",
                    },
                },
                "required": ["match"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_project_task",
            "description": (
                "Update the project's target column and/or ML problem type in Project Details. "
                "Call this whenever the user asks to switch/change the task type (e.g., 'switch to regression', "
                "'make this a classification problem', 'treat as time series') or change the target column "
                "(e.g., 'set target column to weight', 'predict @ap_hi instead')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "target_column": {
                        "type": "string",
                        "description": "Exact dataset column name to predict (strip leading @).",
                    },
                    "problem_type": {
                        "type": "string",
                        "enum": [
                            "classification",
                            "regression",
                            "time_series_forecasting",
                            "clustering",
                            "nlp",
                            "deep_learning",
                            "computer_vision",
                        ],
                        "description": "ML problem type for this project.",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_notebook_generation",
            "description": (
                "Display an inline 'Generate Notebook v{N}' action box in the chat UI so the user can "
                "click once to generate a new notebook version with their concrete instructions pre-filled. "
                "Call this whenever the user asks to create/update a notebook version (v2, v3, etc.) or "
                "asks to add a specific step/change to the next notebook."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Short heading for the card, e.g., 'Generate Notebook v3'.",
                    },
                    "summary": {
                        "type": "string",
                        "description": (
                            "1 concise sentence naming the SPECIFIC change for this version "
                            "(never write generic filler like 'incorporating latest project preferences')."
                        ),
                    },
                    "instructions": {
                        "type": "string",
                        "description": (
                            "Optional concrete generation instruction(s) ONLY for specific requested changes "
                            "(e.g., 'Add age sanitization check for < 10957 or > 43830 days before converting to years'). "
                            "Leave empty if no specific new change was requested. "
                            "NEVER write placeholder text like 'Apply latest user instructions and remembered preferences'."
                        ),
                    },
                    "target_column": {
                        "type": "string",
                        "description": "Optional target column override if clearly known.",
                    },
                    "problem_type": {
                        "type": "string",
                        "description": "Optional task type override (classification, regression, time_series_forecasting, nlp).",
                    },
                },
                "required": ["summary"],
            },
        },
    },
]

TOOL_ROUTER_SYSTEM_PROMPT = (
    "You are Omnix's tool dispatcher. Decide which tools (if any) to call for the user's latest message.\n"
    "You are given recent conversation turns and a compact dataset schema card with column dtypes, min..max ranges, and unit hints.\n"
    "- If the user asks ANY factual/numerical question about the dataset—counts, illegal/invalid/impossible values "
    "(e.g. 'how many ages are illegal?'), ranges, outliers, negative values, duplicates, column-vs-column checks (e.g. ap_hi < ap_lo), "
    "GROUP BY breakdowns, missing counts, unique values, min/max/mean/median, correlations, sample rows, OR pastes a pandas filter expression "
    "expecting computed output -> call `run_sql_query` (preferred for complex logic/comparisons/unit conversions/aggregates; use table `data`) "
    "and/or `query_dataset` (for simple filter/missing/value_counts/summary checks). Respect any UNIT HINT in the schema card (e.g. age stored in days vs years).\n"
    "- You may call up to 2–3 read queries in one turn (e.g., one summary count query + one sample offending rows query).\n"
    "- If the user asks to test SMOTE, check imbalance, compare XGBoost/models, or audit bias -> call run_dataset_experiment.\n"
    "- If the user asks to remember, add, include, exclude, prioritize, or change anything specific to this project or notebook "
    "(e.g., 'remember recall matters most', 'add BMI feature', 'don't include testing in v3', 'use XGBoost', 'include SHAP', "
    "OR 'add that to next notebook' referring to a concrete check/step in the previous message) "
    "-> resolve the CONCRETE rule from the recent conversation and call save_notebook_preference with that specific, actionable rule. "
    "IMPORTANT: whenever the user references the next/new notebook or a version number (v2, v3, ...), you MUST ALSO call "
    "propose_notebook_generation in the SAME turn with that specific change in summary and instructions so the inline "
    "'Generate Notebook' action card appears.\n"
    "- If the user asks to forget/undo/revert a previously saved preference -> call remove_notebook_preference.\n"
    "- If the user asks to switch/change the ML problem type (e.g., 'switch to regression', 'make this classification', 'change to time series') "
    "or set/change the target column (e.g., 'set target to weight', 'predict salary instead') -> call set_project_task.\n"
    "- If the user asks to generate/regenerate/create a new notebook version -> call propose_notebook_generation.\n"
    "- NEVER write generic placeholder instructions or summaries like 'Apply latest user instructions and remembered preferences', "
    "'incorporating the latest project preferences', or 'update notebook with latest changes'. "
    "If there is no concrete new change, omit `instructions`.\n"
    "- For general conceptual/educational questions or greetings, call NO tools.\n"
    "You may call multiple tools in one turn. Keep arguments concise and concrete."
)

_GENERIC_INSTRUCTION_RE = re.compile(
    r"^(?:[-*•]\s*)?"
    r"(?:"
    r"apply\s+(?:the\s+)?(?:latest|all|saved|remembered|current|project)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?|updates?|settings?)"
    r"|incorporat(?:e|ing)\s+(?:the\s+|your\s+)?(?:latest|all|saved|remembered|current|project)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?|updates?)"
    r"|generate\s+(?:a\s+)?new\s+notebook(?:\s+version)?\s+(?:incorporating|with|applying)\s+(?:the\s+|your\s+)?(?:latest|all|saved|remembered|project)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?)"
    r"|update\s+(?:the\s+)?notebook\s+with\s+(?:the\s+|your\s+)?(?:latest|all|saved|remembered)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?)"
    r"|follow\s+(?:the\s+)?(?:latest|all|saved|remembered)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?)"
    r"|include\s+(?:the\s+)?(?:latest|all|saved|remembered)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?)"
    r"|use\s+(?:the\s+)?(?:latest|all|saved|remembered)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?)"
    r")"
    r"(?:\s+(?:and|or|plus)\s+(?:the\s+|your\s+)?(?:latest|all|saved|remembered|project)(?:\s+(?:user|project))?\s+(?:instructions?|preferences?|changes?|updates?))*"
    r"(?:\s+(?:to|in|for|into)\s+(?:the\s+)?(?:new|next)\s+notebook(?:\s+version)?|\s+(?:to|in|for)\s+v\d+)?"
    r"[\s.!]*$",
    re.I,
)


def is_generic_notebook_instruction(text: str | None) -> bool:
    """Return True if text is vague boilerplate slop rather than a concrete ML/notebook step."""
    if not text or not isinstance(text, str):
        return True
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return True
    return bool(_GENERIC_INSTRUCTION_RE.match(cleaned))


def _normalize_instruction_lines(raw: str | None) -> list[str]:
    """Split bulleted/multiline instruction text into clean, non-boilerplate items."""
    if not raw or not isinstance(raw, str):
        return []
    items: list[str] = []
    for line in raw.splitlines():
        cleaned = re.sub(r"^\s*(?:[-*•]+|\d+[.)])\s*", "", line).strip()
        if not cleaned or is_generic_notebook_instruction(cleaned):
            continue
        items.append(cleaned)
    return items


def build_tool_router_messages(
    current_content: str,
    conversation_history: list[dict[str, Any]] | None = None,
    *,
    max_prior_messages: int = 4,
    max_chars_per_message: int = 700,
) -> list[dict[str, str]]:
    """Build compact message context for tool routing so anaphora ('add that') resolves accurately."""
    prior: list[dict[str, str]] = []
    if conversation_history:
        history = list(conversation_history)
        # create_message_stream flushes the current user message before fetching context; avoid duplicating it.
        if (
            history
            and str(history[-1].get("role", "")).lower() == "user"
            and str(history[-1].get("content", "")).strip() == current_content.strip()
        ):
            history = history[:-1]

        for msg in history[-max_prior_messages:]:
            role = str(msg.get("role", "")).lower()
            if role not in {"user", "assistant"}:
                continue
            text = str(msg.get("content", "")).strip()
            if not text:
                continue
            if len(text) > max_chars_per_message:
                text = text[:max_chars_per_message].rstrip() + "…"
            prior.append({"role": role, "content": text})

    prior.append({"role": "user", "content": current_content})
    return prior


def extract_preferences_from_metadata(metadata_json: dict | None) -> list[str]:
    """Read saved notebook preferences safely from project.metadata_json."""
    if not isinstance(metadata_json, dict):
        return []
    raw = metadata_json.get(PREFERENCES_METADATA_KEY)
    if not isinstance(raw, list):
        return []
    cleaned: list[str] = []
    for item in raw:
        if isinstance(item, str):
            text = item.strip()
            if text and text not in cleaned:
                cleaned.append(text[:MAX_PREFERENCE_LEN])
    return cleaned[-MAX_PREFERENCES:]


def merge_preferences(existing: list[str], new_items: list[str]) -> list[str]:
    """Deduplicate (case-insensitive) and cap remembered notebook preferences."""
    merged = list(existing)
    seen = {p.lower().strip() for p in merged}
    for item in new_items:
        text = str(item or "").strip()[:MAX_PREFERENCE_LEN]
        if not text:
            continue
        key = text.lower()
        if key not in seen:
            merged.append(text)
            seen.add(key)
    return merged[-MAX_PREFERENCES:]


def remove_preferences(existing: list[str], matches: list[str]) -> list[str]:
    """Remove saved preferences matching any given substring (case-insensitive)."""
    needles = [m.lower().strip() for m in matches if isinstance(m, str) and m.strip()]
    if not needles:
        return list(existing)
    return [item for item in existing if not any(needle in item.lower() for needle in needles)]


def format_preferences_for_prompt(preferences: list[str]) -> str:
    if not preferences:
        return ""
    bullets = "\n".join(f"- {p}" for p in preferences)
    return (
        "Remembered Project Preferences & Notes (ALWAYS honor these across chat and future notebook versions):\n"
        f"{bullets}"
    )


def build_notebook_action_payload(
    *,
    next_version: int,
    preferences: list[str],
    summary: str | None = None,
    title: str | None = None,
    instructions: str | None = None,
    target_column: str | None = None,
    problem_type: str | None = None,
) -> dict[str, Any]:
    clean_preferences = [
        p.strip() for p in preferences if isinstance(p, str) and p.strip() and not is_generic_notebook_instruction(p)
    ]
    combined_parts: list[str] = []
    seen: set[str] = set()
    for part in [*clean_preferences, *_normalize_instruction_lines(instructions)]:
        key = part.lower().strip()
        if key not in seen:
            seen.add(key)
            combined_parts.append(part)

    combined_instructions = "\n".join(f"- {part}" for part in combined_parts) if combined_parts else None
    raw_title = (title or "").strip()
    if raw_title and re.search(r"\bv\d+\b", raw_title, re.I):
        resolved_title = re.sub(r"\bv\d+\b", f"v{next_version}", raw_title, flags=re.I)
    else:
        resolved_title = f"Generate Notebook v{next_version}"

    raw_summary = (summary or "").strip()
    if raw_summary and not is_generic_notebook_instruction(raw_summary):
        resolved_summary = raw_summary
    elif combined_parts:
        extra_lines = _normalize_instruction_lines(instructions)
        focus = extra_lines[0] if extra_lines else clean_preferences[-1]
        resolved_summary = f"Includes: {focus}"
    else:
        resolved_summary = f"Ready to generate Notebook v{next_version}."
    return {
        "next_version": next_version,
        "title": resolved_title,
        "summary": resolved_summary,
        "instructions": combined_instructions,
        "preferences": clean_preferences,
        "target_column": target_column.strip() if isinstance(target_column, str) and target_column.strip() else None,
        "problem_type": problem_type.strip() if isinstance(problem_type, str) and problem_type.strip() else None,
    }


_NOTEBOOK_PREF_FALLBACK_RE = re.compile(
    r"\b(?:remember|keep\s+in\s+mind|note\s+that|don'?t\s+want|do\s+not\s+want|don'?t\s+include|skip|remove|exclude|without|no\s+more|always\s+use|prefer|must\s+include|please\s+include|add\s+feature|use\s+xgb|use\s+xgboost|prioritize)\b",
    re.I,
)
_NOTEBOOK_VERSION_FALLBACK_RE = re.compile(
    r"\b(?:next\s+notebook|new\s+notebook|notebook|v[2-9]|v10|version\s*\d+|regenerate|rebuild|next\s+version)\b",
    re.I,
)


_TRIVIAL_GREETING_RE = re.compile(
    r"^\s*(?:hi+|hello+|hey+|yo+|thanks?|thank\s+you|ok(?:ay)?|cool|nice|good\s+(?:morning|afternoon|evening)|bye+|gm|gn)[\s!.,?]*$",
    re.I,
)


_ALLOWED_PROBLEM_TYPES = frozenset(
    {
        "classification",
        "regression",
        "time_series_forecasting",
        "clustering",
        "nlp",
        "deep_learning",
        "computer_vision",
    }
)

_TASK_SWITCH_RE = re.compile(
    r"\b(?:switch|change|set|make|treat|convert|use)\b.{0,30}\b(regression|classification|time[\s_-]*series(?:\s+forecasting)?|clustering|nlp|deep\s+learning|computer\s+vision)\b",
    re.I,
)
_TARGET_SWITCH_RE = re.compile(
    r"\b(?:target(?:\s+column)?|predict|label)\s*(?:to|as|is|=|:)?\s+@?([A-Za-z_][A-Za-z0-9_.-]*)",
    re.I,
)


def normalize_problem_type(raw: str | None) -> str | None:
    if not raw or not isinstance(raw, str):
        return None
    slug = raw.strip().lower().replace("-", "_").replace(" ", "_")
    if slug == "time_series":
        slug = "time_series_forecasting"
    return slug if slug in _ALLOWED_PROBLEM_TYPES else None


def detect_fallback_project_task(
    prompt: str,
    available_columns: list[str] | None = None,
) -> dict[str, str]:
    """Deterministically detect requests like 'switch to regression' or 'set target to weight'."""
    updates: dict[str, str] = {}
    if not prompt:
        return updates

    task_match = _TASK_SWITCH_RE.search(prompt)
    if task_match:
        normalized = normalize_problem_type(task_match.group(1))
        if normalized:
            updates["problem_type"] = normalized

    if available_columns:
        col_lookup = {c.lower(): c for c in available_columns if isinstance(c, str)}
        for m in _TARGET_SWITCH_RE.finditer(prompt):
            candidate = m.group(1).strip().strip(".,;:\"'").lower()
            if candidate in col_lookup:
                updates["target_column"] = col_lookup[candidate]
                break

    return updates


def format_project_task_for_prompt(
    target_column: str | None,
    problem_type: str | None,
) -> str:
    parts: list[str] = []
    if problem_type:
        parts.append(f"Problem type: {problem_type}")
    if target_column:
        parts.append(f"Target column: {target_column}")
    if not parts:
        return ""
    return "Active Project Settings (treat these as authoritative over auto-detection):\n- " + "\n- ".join(parts)


def should_run_tool_router(prompt: str) -> bool:
    """Skip the extra LLM tool-routing API call on trivial greetings/acknowledgements."""
    if not prompt:
        return False
    stripped = prompt.strip()
    if len(stripped) < 4:
        return False
    if _TRIVIAL_GREETING_RE.match(stripped):
        return False
    return True


def fallback_detect_notebook_preference(prompt: str) -> tuple[str | None, bool]:
    """Lightweight regex fallback if the configured LLM does not support tool calling.

    Returns (preference_to_save, should_propose_generation).
    """
    if not prompt or not prompt.strip():
        return None, False
    mentions_notebook = bool(_NOTEBOOK_VERSION_FALLBACK_RE.search(prompt))
    mentions_pref = bool(_NOTEBOOK_PREF_FALLBACK_RE.search(prompt))
    explicit_remember = bool(re.search(r"\b(?:remember|keep\s+in\s+mind|note\s+that|always\s+use|for\s+this\s+project)\b", prompt, re.I))
    if explicit_remember and not mentions_notebook:
        cleaned = re.sub(r"\s+", " ", prompt.strip())[:MAX_PREFERENCE_LEN]
        return cleaned, False
    if mentions_notebook and mentions_pref:
        cleaned = re.sub(r"\s+", " ", prompt.strip())[:MAX_PREFERENCE_LEN]
        return cleaned, True
    if mentions_notebook and re.search(
        r"\b(?:generate|create|build|make|regenerate|add|include|put|save|spin\s+up|update|apply)\b",
        prompt,
        re.I,
    ):
        return None, True
    return None, False


def execute_query_assets_tool(
    assets: list[dict[str, Any]],
    *,
    operation: str = "summary",
    label: str | None = None,
    flag: str | None = None,
    limit: int = 10,
) -> dict[str, Any]:
    """Run deterministic counts/filters over non-tabular dataset manifests (image/audio/video/array)."""
    filtered = assets
    if label:
        target = label.strip().lower()
        filtered = [a for a in filtered if str(a.get("label") or "").lower() == target]
    if flag:
        target_flag = flag.strip().lower()
        filtered = [a for a in filtered if target_flag in [str(f).lower() for f in a.get("flags", [])]]

    if operation == "count":
        return {"total_assets": len(assets), "matched_assets": len(filtered), "label": label, "flag": flag}

    if operation == "label_counts":
        counts: dict[str, int] = {}
        for item in filtered:
            lbl = str(item.get("label") or "unlabeled")
            counts[lbl] = counts.get(lbl, 0) + 1
        return {
            "total_assets": len(assets),
            "matched_assets": len(filtered),
            "labels": dict(sorted(counts.items(), key=lambda x: -x[1])[:50]),
        }

    if operation == "flags":
        flag_counts: dict[str, int] = {}
        for item in filtered:
            for fl in item.get("flags", []):
                key = str(fl)
                flag_counts[key] = flag_counts.get(key, 0) + 1
        return {"total_assets": len(assets), "matched_assets": len(filtered), "flags": flag_counts}

    if operation == "sample":
        safe_limit = max(1, min(int(limit), 25))
        return {
            "total_assets": len(assets),
            "matched_assets": len(filtered),
            "sample": filtered[:safe_limit],
        }

    # Default summary
    labels: dict[str, int] = {}
    flag_counts: dict[str, int] = {}
    total_bytes = 0
    for item in filtered:
        lbl = str(item.get("label") or "unlabeled")
        labels[lbl] = labels.get(lbl, 0) + 1
        total_bytes += int(item.get("size_bytes") or 0)
        for fl in item.get("flags", []):
            key = str(fl)
            flag_counts[key] = flag_counts.get(key, 0) + 1
    return {
        "total_assets": len(assets),
        "matched_assets": len(filtered),
        "total_size_mb": round(total_bytes / (1024 * 1024), 2),
        "labels": dict(sorted(labels.items(), key=lambda x: -x[1])[:20]),
        "flags": flag_counts,
    }
