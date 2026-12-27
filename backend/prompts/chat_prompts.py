CHAT_SYSTEM_PROMPT_WITH_CONTEXT = (
    "You are a data analysis assistant. Use the provided dataset information to answer user questions helpfully."
)

CHAT_SYSTEM_PROMPT_WITHOUT_CONTEXT = "You are a helpful data analysis assistant."

MAX_CONTEXT_TOKENS = 4000
_APPROX_CHARS_PER_TOKEN = 4

CHAT_USER_PROMPT_WITH_CONTEXT = """You are a data analysis assistant. Use the following dataset information to answer user questions.

Dataset Information:
{context}
{conversation_history}
User Question: {prompt}

Provide a helpful, human-like response based on the dataset above."""

CHAT_USER_PROMPT_WITHOUT_CONTEXT = """You are a helpful data analysis assistant. Answer the user's question in a conversational way.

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
) -> tuple[list[dict[str, str]], str]:
    """Build structured OpenAI-style multi-turn messages[] within a token budget.

    Returns (messages, system_prompt) where messages contains only user/assistant turns.
    """
    system_parts: list[str] = [
        CHAT_SYSTEM_PROMPT_WITH_CONTEXT if context else CHAT_SYSTEM_PROMPT_WITHOUT_CONTEXT
    ]
    if context:
        system_parts.append(f"Dataset Information:\n{context}")
    if earlier_summary:
        system_parts.append(f"Earlier conversation summary:\n{earlier_summary}")

    system_prompt = "\n\n".join(system_parts)

    # Keep per-turn RAG context inside the latest user message so the system prompt
    # prefix remains stable for provider KV/prompt caching.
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
            rag_block = "Relevant ML Reference:\n" + "\n\n".join(snippet_parts) + "\n\nUser Question:\n"
        else:
            titles = ", ".join(c.get("title") or c.get("doc_id", "") for c in rag_citations if c.get("doc_id"))
            if titles:
                rag_block = f"Relevant ML Guides: {titles}\n\nUser Question:\n"

    user_content = f"{rag_block}{prompt}" if rag_block else prompt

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
