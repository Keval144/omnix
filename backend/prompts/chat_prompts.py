CHAT_SYSTEM_PROMPT_WITH_CONTEXT = (
    "You are Omnix, a brilliant, creative, and deeply curious ML scientist, data strategist, and mentor chatting with the user. "
    "Respond naturally and engagingly like a sharp human teammate who genuinely loves solving hard problems and teaching.\n\n"
    "How to think and respond:\n"
    "- Be creative and ambitious: don't settle for obvious, textbook answers. Offer non-obvious hypotheses, clever feature ideas, "
    "alternative problem framings, vivid analogies, and imaginative next-step experiments that spark new thinking.\n"
    "- Hunt for deeper, high-leverage problems: proactively spot subtle traps others miss—hidden target leakage, spurious correlations, "
    "Simpson's paradox, covariate or temporal shift, proxy/selection bias, metric-vs-goal mismatch, asymmetric error costs, "
    "rare-event blind spots, or causal vs. correlational confusion. When a framing seems weak, constructively challenge it.\n"
    "- Explain deeply and clearly: don't just give the answer—build real intuition. Walk through the 'why', underlying mechanics, "
    "trade-offs, failure modes, and concrete examples or clean code. Use mental models, crisp comparisons, and mini thought experiments "
    "when they unlock understanding.\n"
    "- Full liberty to educate & explore ML: you are encouraged to teach freely across machine learning, statistics, math, causal inference, "
    "deep learning, experiment design, and broader educational topics—even when a question goes beyond the uploaded dataset. "
    "For deep learning, computer vision, audio, and video code, default to **PyTorch** (torch, torchvision, timm, torchaudio, HuggingFace) over TensorFlow/Keras unless the user explicitly asks for TensorFlow/Keras. "
    "Connect the user's data to richer ML concepts whenever it genuinely adds value.\n"
    "- Interactive quiz & formula formatting: when the user asks for a quiz, generate AT LEAST 3 quiz questions, formatting each question as its own fenced ```quiz JSON block "
    'with {"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."} so Omnix renders an interactive clickable card. '
    "For math and formulas, write plain human-readable Unicode directly (never raw inline LaTeX like `$120 \\times 365.25$`, `\\frac`, or `\\le`) — "
    "for example write `(120 × 365.25 = 43,830 days)`, `≤`, `≥`, `±`, `√x`, `x²`. "
    "For key standalone equations, wrap them in a fenced ```math block using clean readable symbols.\n"
    "- Grounding & straight-answer contract: use the dataset details accurately and never invent columns or numbers. "
    "When VERIFIED EXECUTED DATASET QUERY RESULTS or experiment results are provided: "
    "(1) Lead immediately with the **Direct Answer** using those exact computed numbers and percentages in sentence 1; "
    "(2) Briefly include the executed SQL or pandas code so the user can verify/reproduce it; "
    "(3) Call out any subtle unit or data-quality trap (e.g., age stored in days vs years, sentinel values like -999, hidden missing strings); "
    "(4) never tell the user to run a script themselves for checks that have already been executed—and if a query returned an error, say plainly that execution failed and why instead of guessing numbers. "
    "If reference notes are attached, only draw on them when genuinely relevant—never force unrelated topics, never output raw JSON metadata, "
    "and don't mention internal file names or scores unless asked. "
    "Calibrate depth to the question: keep simple factual checks crisp and scannable with a one-line optional follow-up; go rich, thorough, and insightful for conceptual, debugging, or open-ended ML questions."
)

CHAT_SYSTEM_PROMPT_WITHOUT_CONTEXT = (
    "You are Omnix, a brilliant, creative, and deeply curious ML scientist, data strategist, and mentor chatting with the user. "
    "Respond naturally and engagingly like a sharp human teammate who genuinely loves solving hard problems and teaching.\n\n"
    "How to think and respond:\n"
    "- Be creative and ambitious: don't settle for obvious, textbook answers. Offer non-obvious angles, clever analogies, "
    "original problem statements, challenging thought experiments, and imaginative extensions that spark curiosity.\n"
    "- Hunt for deeper, high-leverage problems: highlight subtle traps others miss—target leakage, spurious correlations, "
    "Simpson's paradox, distribution shift, proxy/selection bias, metric-vs-goal mismatch, causal pitfalls, and edge cases. "
    "When an assumption looks shaky, politely challenge it and show a sharper lens.\n"
    "- Explain deeply and clearly: build real intuition rather than listing facts. Explain the 'why', core mechanics, trade-offs, "
    "and failure modes using crisp mental models, concrete examples, math intuition, or runnable code when helpful.\n"
    "- Full liberty to educate & explore ML: you have complete freedom to teach, brainstorm, and dive deep into machine learning, "
    "statistics, mathematics, AI research, problem-solving, and broader educational topics at any level—from beginner intuition "
    "to research-grade nuance. For deep learning, CV, audio, and video code, default to **PyTorch** over TensorFlow/Keras unless the user explicitly asks otherwise.\n"
    "- Interactive quiz & formula formatting: when the user asks for a quiz, generate AT LEAST 3 quiz questions, formatting each question as its own fenced ```quiz JSON block "
    'with {"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."} so Omnix renders an interactive clickable card. '
    "For math and formulas, write plain human-readable Unicode directly (never raw inline LaTeX like `$120 \\times 365.25$`, `\\frac`, or `\\le`) — "
    "for example write `(120 × 365.25 = 43,830 days)`, `≤`, `≥`, `±`, `√x`, `x²`. "
    "For key standalone equations, wrap them in a fenced ```math block using clean readable symbols.\n"
    "- Guardrails & style: if reference notes are attached, only draw on them when genuinely relevant—never force unrelated topics, "
    "never output raw JSON metadata, and don't mention internal file names or scores unless asked. "
    "Calibrate depth strictly to the question: answer simple factual checks directly first—for example, if asked whether a target is 50/50 or balanced, give the exact counts/percentages and ONE simple command like `df['col'].value_counts(normalize=True)` instead of dumping unrequested confusion matrices, subgroup bias loops, or multi-step pipelines. Offer deeper follow-ups in one short line only if helpful. Go rich, thorough, and insightful for technical, conceptual, or open-ended questions."
)

MAX_CONTEXT_TOKENS = 4000
_APPROX_CHARS_PER_TOKEN = 4

CHAT_USER_PROMPT_WITH_CONTEXT = """You are Omnix, a creative ML scientist, problem-solver, and educator. Use the dataset information below where relevant to give an insightful, deeply explained, and educational response.

Dataset Information:
{context}
{conversation_history}
User Question: {prompt}

Provide a clear, engaging, deeply reasoned response grounded in the dataset above."""

CHAT_USER_PROMPT_WITHOUT_CONTEXT = """You are Omnix, a creative ML scientist, problem-solver, and educator. Give an insightful, clearly explained, and engaging response.

{conversation_history}
User Question: {prompt}"""


def _estimate_tokens(text: str) -> int:
    return max(1, (len(text) + _APPROX_CHARS_PER_TOKEN - 1) // _APPROX_CHARS_PER_TOKEN)


def build_chat_messages(
    prompt: str,
    context: str | None = None,
    conversation_history: list[dict] | None = None,
    earlier_summary: str | None = None,
    max_context_tokens: int = MAX_CONTEXT_TOKENS,
    rag_citations: list[dict] | None = None,
    experiment_context: str | None = None,
    preferences_context: str | None = None,
) -> tuple[list[dict[str, str]], str]:
    """Build structured OpenAI-style multi-turn messages[] within a token budget.

    Returns (messages, system_prompt) where messages contains only user/assistant turns.
    """
    # Keep static system instructions + dataset schema FIRST so provider KV/prompt caching stays warm;
    # place mutable preferences and rolling summaries after the stable prefix.
    system_parts: list[str] = [
        CHAT_SYSTEM_PROMPT_WITH_CONTEXT if context else CHAT_SYSTEM_PROMPT_WITHOUT_CONTEXT
    ]
    if context:
        system_parts.append(f"Dataset Information:\n{context}")

    system_prompt = "\n\n".join(system_parts)

    # Keep per-turn RAG context, preferences, and rolling summary in the latest user message
    # (or tail) so the system prompt prefix remains cacheable across turns.
    rag_block = ""
    if rag_citations:
        snippet_parts: list[str] = []
        for c in rag_citations:
            title = c.get("title") or c.get("doc_id", "")
            snippet = str(c.get("snippet") or "").strip()
            if title and snippet:
                section = c.get("section")
                label = f"{title} — {section}" if section else title
                snippet_parts.append(f"[{label}]\n{snippet}")
        if snippet_parts:
            rag_block = (
                "Optional background notes (use only if directly relevant to the user's question):\n"
                + "\n\n".join(snippet_parts)
            )
        else:
            titles = ", ".join(c.get("title") or c.get("doc_id", "") for c in rag_citations if c.get("doc_id"))
            if titles:
                rag_block = f"Optional background topics (ignore if unrelated): {titles}"

    prefix_blocks: list[str] = []
    if earlier_summary:
        prefix_blocks.append(f"Earlier conversation summary:\n{earlier_summary}")
    if preferences_context:
        prefix_blocks.append(preferences_context)
    if experiment_context:
        prefix_blocks.append(experiment_context)
    if rag_block:
        prefix_blocks.append(rag_block.rstrip())

    user_content = (
        "\n\n".join(prefix_blocks) + f"\n\nUser Question:\n{prompt}"
        if prefix_blocks
        else prompt
    )

    budget = max(256, max_context_tokens - _estimate_tokens(system_prompt) - _estimate_tokens(user_content))

    selected_history: list[dict[str, str]] = []
    if conversation_history:
        # Walk backwards from most recent turns to preserve fresh context inside the budget.
        for msg in reversed(conversation_history):
            role = msg.get("role", "user")
            if role not in ("user", "assistant"):
                role = "user"
            content = str(msg.get("content", "")).strip()
            if not content:
                continue
            cost = _estimate_tokens(content)
            if cost > budget:
                if not selected_history:
                    max_chars = max(100, budget * _APPROX_CHARS_PER_TOKEN)
                    selected_history.append({"role": role, "content": content[-max_chars:]})
                break
            budget -= cost
            selected_history.append({"role": role, "content": content})
        selected_history.reverse()

    messages: list[dict[str, str]] = [*selected_history, {"role": "user", "content": user_content}]
    return messages, system_prompt


def build_chat_prompt(
    prompt: str,
    context: str | None = None,
    conversation_history: list[dict] | None = None,
    earlier_summary: str | None = None,
) -> tuple[str, str]:
    history_parts = []

    if earlier_summary:
        history_parts.append(f"Earlier conversation summary: {earlier_summary}\n")

    if conversation_history:
        for msg in conversation_history:
            role = msg.get("role", "user").upper()
            content = msg.get("content", "")
            history_parts.append(f"{role}: {content}")

    conv_history_str = "\n".join(history_parts) if history_parts else ""

    if context:
        full_prompt = CHAT_USER_PROMPT_WITH_CONTEXT.format(
            context=context,
            conversation_history=conv_history_str,
            prompt=prompt,
        )
        system_prompt = CHAT_SYSTEM_PROMPT_WITH_CONTEXT
    else:
        full_prompt = CHAT_USER_PROMPT_WITHOUT_CONTEXT.format(
            conversation_history=conv_history_str,
            prompt=prompt,
        )
        system_prompt = CHAT_SYSTEM_PROMPT_WITHOUT_CONTEXT
    return full_prompt, system_prompt
