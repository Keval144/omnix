import json
import logging
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from constants import MAX_CHAT_PAGE_SIZE, RECENT_MESSAGES_WINDOW, SUMMARY_THRESHOLD
from db.session import SessionLocal
from llm.iflow_client import IFlowClient
from models.chat import ChatMessage, ChatRole, ChatSession
from models.dataset import Dataset
from models.project import Project
from models.token import TokenRequestType
from prompts.chat_prompts import build_chat_prompt
from services.project_service import ProjectService
from services.summary_service import build_conversation_history, summarize_messages
from services.token_service import TokenService
from utils.token_counter import count_tokens

logger = logging.getLogger(__name__)


class ChatService:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.project_service = ProjectService(session)
        self.token_service = TokenService(session)

    async def create_message(
        self, project_id: UUID, user_id: str, content: str, session_id: UUID | None
    ) -> tuple[ChatSession, ChatMessage, ChatMessage]:
        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        chat_session = await self._get_or_create_session(project.project_id, session_id)

        user_message = ChatMessage(session_id=chat_session.session_id, role=ChatRole.USER, content=content)
        self.session.add(user_message)
        await self.session.flush()

        conversation_history, earlier_summary, summary_tokens, _, _ = await self._get_conversation_context(
            chat_session
        )

        response_content, tokens_used = await self._get_dataset_context_and_generate(
            project.project_id, content, conversation_history, earlier_summary
        )

        total_tokens = tokens_used + summary_tokens
        await self.token_service.increment_tokens(
            user_id=user_id,
            project_id=project_id,
            tokens_used=total_tokens,
            request_type=TokenRequestType.CHAT,
        )

        assistant_message = ChatMessage(
            session_id=chat_session.session_id,
            role=ChatRole.ASSISTANT,
            content=response_content,
        )
        self.session.add(assistant_message)
        chat_session.total_tokens_used += total_tokens
        await self.session.commit()
        return chat_session, user_message, assistant_message

    async def create_message_stream(
        self, project_id: UUID, user_id: str, content: str, session_id: UUID | None
    ):
        # Phase 1: short-lived DB transaction to save user_message & read prompt context, then release connection.
        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        chat_session = await self._get_or_create_session(project.project_id, session_id)

        user_message = ChatMessage(session_id=chat_session.session_id, role=ChatRole.USER, content=content)
        self.session.add(user_message)
        await self.session.flush()

        user_event_payload = {
            "message_id": str(user_message.message_id),
            "session_id": str(user_message.session_id),
            "role": user_message.role.value,
            "content": user_message.content,
            "created_at": user_message.created_at.isoformat(),
        }
        chat_session_id = chat_session.session_id

        conversation_history, earlier_summary, summary_tokens, total_messages, cached_summary_count = (
            await self._get_conversation_context(chat_session)
        )

        dataset = await self._get_dataset_context(project.project_id)
        context = self._build_context_from_dataset(dataset) if (dataset and dataset.summary) else None

        await self.session.commit()
        await self.session.close()

        yield f"data: {json.dumps(user_event_payload)}\n\n"

        full_prompt, system_prompt = build_chat_prompt(
            content, context, conversation_history, earlier_summary
        )
        prompt_tokens = count_tokens(full_prompt) + count_tokens(system_prompt)

        # Phase 2: stream from LLM with zero DB connections held open.
        accumulated_content = ""
        try:
            async for chunk in IFlowClient.generate_stream_async(full_prompt, system_prompt):
                accumulated_content += chunk
                yield f"data: {chunk}\n\n"
        except Exception as exc:
            logger.error(f"Error during LLM stream for session {chat_session_id}: {exc}", exc_info=True)
            yield f"data: {json.dumps({'error': 'LLM streaming request failed. Please try again.'})}\n\n"
            yield "data: [DONE]\n\n"
            return

        response_tokens = count_tokens(accumulated_content)
        total_tokens = prompt_tokens + response_tokens + summary_tokens
        logger.info(
            f"LLM streaming request: {total_tokens} tokens (prompt: {prompt_tokens}, response: {response_tokens})"
        )

        # Phase 3: short-lived DB transaction to persist assistant_message, tokens, and cached summary.
        async with SessionLocal() as write_session:
            token_service = TokenService(write_session)
            await token_service.increment_tokens(
                user_id=user_id,
                project_id=project_id,
                tokens_used=total_tokens,
                request_type=TokenRequestType.CHAT,
            )

            assistant_message = ChatMessage(
                session_id=chat_session_id,
                role=ChatRole.ASSISTANT,
                content=accumulated_content,
            )
            write_session.add(assistant_message)

            persisted_session = await write_session.scalar(
                select(ChatSession).where(ChatSession.session_id == chat_session_id)
            )
            if persisted_session:
                persisted_session.total_tokens_used += total_tokens
                if earlier_summary is not None and total_messages > cached_summary_count:
                    persisted_session.summary = earlier_summary
                    persisted_session.summary_message_count = max(0, total_messages - RECENT_MESSAGES_WINDOW)

            await write_session.commit()

        yield "data: [DONE]\n\n"

    async def _get_conversation_context(
        self, chat_session: ChatSession
    ) -> tuple[list[dict], str | None, int, int, int]:
        total_messages = (
            await self.session.scalar(
                select(func.count(ChatMessage.message_id)).where(
                    ChatMessage.session_id == chat_session.session_id
                )
            )
            or 0
        )

        # Fetch only the most recent window in SQL instead of loading entire history into RAM.
        recent_stmt = (
            select(ChatMessage)
            .where(ChatMessage.session_id == chat_session.session_id)
            .order_by(ChatMessage.created_at.desc(), ChatMessage.message_id.desc())
            .limit(RECENT_MESSAGES_WINDOW)
        )
        recent_messages = list(reversed(list((await self.session.scalars(recent_stmt)).all())))

        earlier_summary = chat_session.summary
        summary_tokens = 0
        cached_count = chat_session.summary_message_count or 0
        unsummarized_older = max(0, total_messages - RECENT_MESSAGES_WINDOW - cached_count)

        # Only invoke summary LLM when enough new messages have aged out of the recent window.
        if total_messages > SUMMARY_THRESHOLD and (earlier_summary is None or unsummarized_older >= RECENT_MESSAGES_WINDOW):
            older_limit = max(0, total_messages - RECENT_MESSAGES_WINDOW - cached_count)
            if older_limit > 0:
                older_stmt = (
                    select(ChatMessage)
                    .where(ChatMessage.session_id == chat_session.session_id)
                    .order_by(ChatMessage.created_at.asc(), ChatMessage.message_id.asc())
                    .offset(cached_count)
                    .limit(older_limit)
                )
                older_messages = list((await self.session.scalars(older_stmt)).all())
                earlier_summary, summary_tokens = await summarize_messages(
                    older_messages,
                    existing_summary=earlier_summary,
                    session_id=chat_session.session_id,
                )
                if earlier_summary:
                    chat_session.summary = earlier_summary
                    chat_session.summary_message_count = total_messages - RECENT_MESSAGES_WINDOW

        conversation_history = build_conversation_history(recent_messages)
        return conversation_history, earlier_summary, summary_tokens, total_messages, cached_count

    async def _get_dataset_context_and_generate(
        self, project_id: UUID, content: str, conversation_history: list[dict], earlier_summary: str | None
    ) -> tuple[str, int]:
        dataset = await self._get_dataset_context(project_id)
        return await self._generate_response(content, dataset, conversation_history, earlier_summary)

    async def _get_dataset_context(self, project_id: UUID) -> Dataset | None:
        return await self.session.scalar(
            select(Dataset)
            .where(Dataset.project_id == project_id)
            .order_by(Dataset.uploaded_at.desc())
            .limit(1)
        )

    async def _generate_response(
        self, prompt: str, dataset: Dataset | None, conversation_history: list[dict], earlier_summary: str | None
    ) -> tuple[str, int]:
        try:
            context = self._build_context_from_dataset(dataset) if (dataset and dataset.summary) else None

            full_prompt, system_prompt = build_chat_prompt(
                prompt, context, conversation_history, earlier_summary
            )

            prompt_tokens = count_tokens(full_prompt) + count_tokens(system_prompt)
            response = await IFlowClient.generate_async(full_prompt, system_prompt)
            response_tokens = count_tokens(response)

            total_tokens = prompt_tokens + response_tokens
            logger.info(f"LLM request: {total_tokens} tokens (prompt: {prompt_tokens}, response: {response_tokens})")

            return response, total_tokens
        except Exception as e:
            logger.error(f"Error generating response: {str(e)}", exc_info=True)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="LLM request failed. Check IFLOW_API_KEY, IFLOW_API_URL, and outbound network access.",
            ) from e

    def _build_context_from_dataset(self, dataset: Dataset) -> str:
        summary = dataset.summary or {}
        context_parts = [
            f"File: {dataset.file_name}",
            f"Type: {dataset.file_type}",
            f"Rows: {summary.get('rows', 'N/A')}",
            f"Columns: {', '.join(str(c) for c in summary.get('column_names', []))}",
        ]

        if sample := summary.get("sample_rows"):
            context_parts.append(f"Sample Data: {str(sample[:3])}")

        if domain := summary.get("domain"):
            context_parts.append(f"Domain: {domain}")

        if problem_type := summary.get("problem_type"):
            context_parts.append(f"Problem Type: {problem_type}")

        return "\n".join(context_parts)

    async def get_messages(
        self, session_id: UUID, user_id: str, limit: int, cursor: UUID | None
    ) -> tuple[list[ChatMessage], UUID | None, bool]:
        page_size = max(1, min(limit, MAX_CHAT_PAGE_SIZE))
        exists_id = await self.session.scalar(
            select(ChatSession.session_id)
            .join(Project, ChatSession.project_id == Project.project_id)
            .where(ChatSession.session_id == session_id, Project.user_id == user_id)
        )
        if not exists_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")

        stmt: Select[tuple[ChatMessage]] = (
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.created_at.desc(), ChatMessage.message_id.desc())
        )

        if cursor:
            cursor_created_at = await self.session.scalar(
                select(ChatMessage.created_at).where(ChatMessage.message_id == cursor)
            )
            if cursor_created_at:
                stmt = stmt.where(ChatMessage.created_at < cursor_created_at)

        stmt = stmt.limit(page_size + 1)
        rows = list((await self.session.scalars(stmt)).all())

        has_more = len(rows) > page_size
        items = rows[:page_size]
        next_cursor = items[-1].message_id if has_more and items else None
        return items, next_cursor, has_more

    async def get_session(self, session_id: UUID, user_id: str) -> ChatSession:
        session = await self.session.scalar(
            select(ChatSession)
            .options(joinedload(ChatSession.project))
            .join(Project, ChatSession.project_id == Project.project_id)
            .where(ChatSession.session_id == session_id, Project.user_id == user_id)
        )
        if not session:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
        return session

    async def get_session_info(self, session_id: UUID, user_id: str) -> dict:
        session = await self.get_session(session_id, user_id)
        return {
            "session_id": session.session_id,
            "project_id": session.project_id,
            "created_at": session.created_at,
            "total_tokens_used": session.total_tokens_used,
            "project_metadata": session.project.metadata_json,
        }

    async def _get_or_create_session(self, project_id: UUID, session_id: UUID | None) -> ChatSession:
        if session_id:
            session = await self.session.scalar(
                select(ChatSession).where(
                    ChatSession.session_id == session_id,
                    ChatSession.project_id == project_id,
                )
            )
            if not session:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
            return session

        session = ChatSession(project_id=project_id)
        self.session.add(session)
        await self.session.flush()
        return session

    async def get_messages_by_project(
        self, project_id: UUID, user_id: str, limit: int, cursor: UUID | None
    ) -> tuple[list[ChatMessage], UUID | None, bool]:
        project_exists = await self.session.scalar(
            select(Project.project_id).where(Project.project_id == project_id, Project.user_id == user_id)
        )
        if not project_exists:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        chat_session_id = await self.session.scalar(
            select(ChatSession.session_id).where(ChatSession.project_id == project_id).limit(1)
        )
        if not chat_session_id:
            return [], None, False

        return await self.get_messages(chat_session_id, user_id, limit, cursor)
