import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.chat import ChatMessage
from utils.token_counter import count_tokens

logger = logging.getLogger(__name__)

SUMMARY_SYSTEM_PROMPT = "You are a concise assistant that summarizes conversations."
SUMMARY_USER_PROMPT = """Summarize this conversation in 2-3 sentences. Focus on:
- The main topics discussed
- Any decisions or conclusions reached
- The user's goals or questions

{existing_summary_section}Recent Messages:
{conversation}

Summary:"""


async def summarize_messages(
    messages: list[ChatMessage],
    existing_summary: str | None = None,
    session_id: UUID | None = None,
) -> tuple[str | None, int]:
    """Summarize messages incrementally without opening extra DB queries."""
    if not messages:
        return existing_summary, 0

    try:
        from llm.iflow_client import IFlowClient

        conversation_text = "\n".join(
            f"{msg.role.value}: {msg.content}" for msg in messages
        )
        existing_section = (
            f"Previous Summary:\n{existing_summary}\n\n" if existing_summary else ""
        )
        prompt = SUMMARY_USER_PROMPT.format(
            existing_summary_section=existing_section,
            conversation=conversation_text,
        )
        summary, usage = await IFlowClient.generate_with_usage_async(prompt, SUMMARY_SYSTEM_PROMPT)
        if usage and usage.get("total_tokens"):
            tokens_used = int(usage["total_tokens"])
        elif usage and (usage.get("prompt_tokens") or usage.get("completion_tokens")):
            tokens_used = int(usage.get("prompt_tokens", 0)) + int(usage.get("completion_tokens", 0))
        else:
            tokens_used = count_tokens(prompt) + count_tokens(summary)
        logger.info(f"Summary generated for session {session_id}: {tokens_used} tokens")
        return summary.strip(), tokens_used
    except Exception as exc:
        logger.error(f"Error generating summary: {exc}")
        return existing_summary, 0


async def summarize_conversation(session_id: UUID, session: AsyncSession) -> str | None:
    stmt = (
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    messages = list((await session.scalars(stmt)).all())
    summary, _ = await summarize_messages(messages, session_id=session_id)
    return summary


def build_conversation_history(messages: list[ChatMessage]) -> list[dict]:
    return [
        {"role": msg.role.value.lower(), "content": msg.content}
        for msg in messages
    ]
