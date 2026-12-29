import asyncio
import json
import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from config import get_settings
from constants import MAX_CHAT_PAGE_SIZE, RECENT_MESSAGES_WINDOW, SUMMARY_THRESHOLD
from db.session import SessionLocal
from llm.iflow_client import IFlowClient
from models.chat import ChatMessage, ChatMessageStatus, ChatRole, ChatSession
from models.dataset import Dataset
from models.notebook import Notebook
from models.project import Project
from models.token import TokenRequestType
from prompts.chat_prompts import build_chat_messages, build_chat_prompt
from services.chat_tools import (
    CHAT_TOOLS,
    PREFERENCES_METADATA_KEY,
    TOOL_ROUTER_SYSTEM_PROMPT,
    build_notebook_action_payload,
    build_tool_router_messages,
    detect_fallback_project_task,
    extract_preferences_from_metadata,
    fallback_detect_notebook_preference,
    format_preferences_for_prompt,
    format_project_task_for_prompt,
    is_generic_notebook_instruction,
    merge_preferences,
    normalize_problem_type,
    remove_preferences,
    should_run_tool_router,
)
from services.dataset_query_service import (
    build_schema_card,
    compact_query_payload_for_storage,
    detect_fallback_dataset_queries,
    format_dataset_query_for_prompt,
    run_dataset_query_async,
    run_sql_query_async,
)
from services.experiment_service import (
    detect_requested_experiments,
    format_experiments_for_prompt,
    run_experiments_async,
)
from services.rag_service import search_guide_citations
from services.project_service import ProjectService
from services.summary_service import build_conversation_history, summarize_messages
from services.token_service import TokenService
from utils.chat_cache import invalidate_chat_cache
from utils.error_handlers import ERROR_MAPPING, classify_error, safe_raise_llm_error
from utils.token_counter import count_tokens

logger = logging.getLogger(__name__)


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


class ChatService:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.project_service = ProjectService(session)
        self.token_service = TokenService(session)

    async def _next_seq_base(self, chat_session: ChatSession) -> int:
        """Return current highest sequence number using the maintained counter (falling back if legacy 0)."""
        if chat_session.message_count and chat_session.message_count > 0:
            return chat_session.message_count
        max_seq = await self.session.scalar(
            select(func.coalesce(func.max(ChatMessage.seq_num), 0)).where(
                ChatMessage.session_id == chat_session.session_id
            )
        )
        if max_seq and max_seq > 0:
            return int(max_seq)
        return (
            await self.session.scalar(
                select(func.count(ChatMessage.message_id)).where(
                    ChatMessage.session_id == chat_session.session_id
                )
            )
            or 0
        )

    async def _find_existing_by_client_id(
        self, session_id: UUID, client_message_id: str | None
    ) -> ChatMessage | None:
        if not client_message_id:
            return None
        return await self.session.scalar(
            select(ChatMessage).where(
                ChatMessage.session_id == session_id,
                ChatMessage.client_message_id == client_message_id,
            )
        )

    async def create_message(
        self,
        project_id: UUID,
        user_id: str,
        content: str,
        session_id: UUID | None,
        client_message_id: str | None = None,
    ) -> tuple[ChatSession, ChatMessage, ChatMessage]:
        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        chat_session = await self._get_or_create_session(project.project_id, session_id, for_update=True)

        # Idempotency guard: if retry sends same client_message_id, return existing pair.
        existing_user_msg = await self._find_existing_by_client_id(
            chat_session.session_id, client_message_id
        )
        if existing_user_msg:
            existing_assistant = await self.session.scalar(
                select(ChatMessage)
                .where(
                    ChatMessage.session_id == chat_session.session_id,
                    ChatMessage.role == ChatRole.ASSISTANT,
                    ChatMessage.seq_num > existing_user_msg.seq_num,
                )
                .order_by(ChatMessage.seq_num.asc())
                .limit(1)
            )
            if existing_assistant:
                return chat_session, existing_user_msg, existing_assistant

        seq_base = await self._next_seq_base(chat_session)
        now = _now_utc()

        user_message = ChatMessage(
            session_id=chat_session.session_id,
            project_id=project.project_id,
            seq_num=seq_base + 1,
            role=ChatRole.USER,
            status=ChatMessageStatus.COMPLETED,
            client_message_id=client_message_id,
            content=content,
            created_at=now,
        )
        self.session.add(user_message)
        chat_session.message_count = seq_base + 1
        chat_session.last_message_at = now
        await self.session.flush()

        conversation_history, earlier_summary, summary_tokens, _, _, _ = await self._get_conversation_context(
            chat_session
        )

        response_content, tokens_used = await self._get_dataset_context_and_generate(
            project.project_id, content, conversation_history, earlier_summary, user_id=user_id
        )

        total_tokens = tokens_used + summary_tokens
        await self.token_service.increment_tokens(
            user_id=user_id,
            project_id=project_id,
            tokens_used=total_tokens,
            request_type=TokenRequestType.CHAT,
        )

        assistant_now = _now_utc()
        assistant_message = ChatMessage(
            session_id=chat_session.session_id,
            project_id=project.project_id,
            seq_num=seq_base + 2,
            role=ChatRole.ASSISTANT,
            status=ChatMessageStatus.COMPLETED,
            content=response_content,
            created_at=assistant_now,
        )
        self.session.add(assistant_message)
        chat_session.message_count = seq_base + 2
        chat_session.last_message_at = assistant_now
        chat_session.total_tokens_used += total_tokens
        await self.session.commit()

        await invalidate_chat_cache(
            session_id=chat_session.session_id,
            project_id=project.project_id,
            user_id=user_id,
        )
        return chat_session, user_message, assistant_message

    async def create_message_stream(
        self,
        project_id: UUID,
        user_id: str,
        content: str,
        session_id: UUID | None,
        client_message_id: str | None = None,
    ):
        # Phase 1: short-lived DB transaction to persist user_message + placeholder assistant_message
        # (status=STREAMING), read prompt context, and immediately release the DB connection.
        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        chat_session = await self._get_or_create_session(project.project_id, session_id, for_update=True)

        # Idempotency guard: replay existing message pair without re-inserting or re-billing.
        existing_user_msg = await self._find_existing_by_client_id(
            chat_session.session_id, client_message_id
        )
        if existing_user_msg:
            existing_assistant = await self.session.scalar(
                select(ChatMessage)
                .where(
                    ChatMessage.session_id == chat_session.session_id,
                    ChatMessage.role == ChatRole.ASSISTANT,
                    ChatMessage.seq_num > existing_user_msg.seq_num,
                )
                .order_by(ChatMessage.seq_num.asc())
                .limit(1)
            )
            if existing_assistant:
                replay_meta = {
                    "type": "meta",
                    "message_id": str(existing_user_msg.message_id),
                    "assistant_message_id": str(existing_assistant.message_id),
                    "session_id": str(chat_session.session_id),
                    "project_id": str(project.project_id),
                    "seq_num": existing_user_msg.seq_num,
                    "assistant_seq_num": existing_assistant.seq_num,
                    "role": existing_user_msg.role.value,
                    "status": existing_user_msg.status.value,
                    "content": existing_user_msg.content,
                    "created_at": existing_user_msg.created_at.isoformat(),
                }
                yield f"data: {json.dumps(replay_meta)}\n\n"
                if existing_assistant.content:
                    yield f"data: {json.dumps({'type': 'delta', 'text': existing_assistant.content})}\n\n"
                yield "data: [DONE]\n\n"
                return

        seq_base = await self._next_seq_base(chat_session)
        user_now = _now_utc()

        user_message = ChatMessage(
            session_id=chat_session.session_id,
            project_id=project.project_id,
            seq_num=seq_base + 1,
            role=ChatRole.USER,
            status=ChatMessageStatus.COMPLETED,
            client_message_id=client_message_id,
            content=content,
            created_at=user_now,
        )
        self.session.add(user_message)
        chat_session.message_count = seq_base + 1
        chat_session.last_message_at = user_now
        await self.session.flush()

        conversation_history, earlier_summary, summary_tokens, total_messages, cached_summary_count, pending_older_messages = (
            await self._get_conversation_context(chat_session, defer_summarize=True)
        )

        # Write-ahead placeholder for assistant reply so partial content is never lost.
        assistant_now = _now_utc()
        assistant_placeholder = ChatMessage(
            session_id=chat_session.session_id,
            project_id=project.project_id,
            seq_num=seq_base + 2,
            role=ChatRole.ASSISTANT,
            status=ChatMessageStatus.STREAMING,
            content="",
            created_at=assistant_now,
        )
        self.session.add(assistant_placeholder)
        chat_session.message_count = seq_base + 2
        chat_session.last_message_at = assistant_now
        await self.session.flush()

        user_event_payload = {
            "type": "meta",
            "message_id": str(user_message.message_id),
            "assistant_message_id": str(assistant_placeholder.message_id),
            "session_id": str(chat_session.session_id),
            "project_id": str(project.project_id),
            "seq_num": user_message.seq_num,
            "assistant_seq_num": assistant_placeholder.seq_num,
            "role": user_message.role.value,
            "status": user_message.status.value,
            "content": user_message.content,
            "created_at": user_message.created_at.isoformat(),
        }
        chat_session_id = chat_session.session_id
        assistant_message_id = assistant_placeholder.message_id

        dataset = await self._get_dataset_context(project.project_id)
        context = self._build_context_from_dataset(dataset) if (dataset and dataset.summary) else None
        dataset_file_path = dataset.file_path if dataset else None
        dataset_file_type = dataset.file_type if dataset else None
        dataset_summary = dataset.summary if dataset else None
        project_id_val = project.project_id
        saved_preferences = extract_preferences_from_metadata(project.metadata_json)
        latest_version = (
            await self.session.scalar(
                select(func.coalesce(func.max(Notebook.version), 0)).where(
                    Notebook.project_id == project.project_id
                )
            )
            or 0
        )
        next_notebook_version = int(latest_version) + 1

        await self.session.commit()
        await self.session.close()

        await invalidate_chat_cache(
            session_id=chat_session_id,
            project_id=project_id_val,
            user_id=user_id,
        )

        yield f"data: {json.dumps(user_event_payload)}\n\n"

        experiment_context: str | None = None
        new_preferences: list[str] = []
        task_updates: dict[str, str] = {}
        removed_preferences: list[str] = []
        experiments_to_run: list[str] = []
        dataset_queries_to_run: list[dict] = []
        executed_query_payloads: list[dict] = []
        notebook_action_args: dict | None = None
        assistant_metadata: dict = {}
        schema_card = build_schema_card(dataset_summary)

        # Phase 1.5: Run RAG citation search in parallel with schema-aware LLM tool routing.
        # Trivial greetings skip the tool-router LLM call entirely (saves 1 API round-trip).
        async def _maybe_route_tools() -> tuple[list[dict], int]:
            if not should_run_tool_router(content):
                return [], 0
            try:
                router_system = TOOL_ROUTER_SYSTEM_PROMPT
                if schema_card:
                    router_system = f"{router_system}\n\n{schema_card}"
                if saved_preferences:
                    prefs_preview = "\n".join(f"- {p}" for p in saved_preferences[-10:])
                    router_system = (
                        f"{router_system}\n\n"
                        f"Already saved preferences (do not re-save duplicates or treat them as the new request):\n"
                        f"{prefs_preview}"
                    )
                router_messages = build_tool_router_messages(content, conversation_history)
                tool_resp = await IFlowClient.generate_with_tools_async(
                    messages=router_messages,
                    system_prompt=router_system,
                    tools=CHAT_TOOLS,
                    temperature=0.0,
                    model=get_settings().iflow_chat_model,
                    timeout=10.0,
                )
                usage = tool_resp.get("usage") or {}
                r_tokens = int(
                    usage.get("total_tokens")
                    or (int(usage.get("prompt_tokens") or 0) + int(usage.get("completion_tokens") or 0))
                )
                return tool_resp.get("tool_calls") or [], max(0, r_tokens)
            except Exception as exc:
                logger.debug(f"Tool routing skipped for session {chat_session_id}: {exc}")
                return [], 0

        async def _maybe_summarize_older() -> tuple[str | None, int, bool]:
            if not pending_older_messages:
                return earlier_summary, summary_tokens, False
            try:
                new_summary, extra_tokens = await summarize_messages(
                    pending_older_messages,
                    existing_summary=earlier_summary,
                    session_id=chat_session_id,
                )
                if new_summary:
                    return new_summary, extra_tokens, True
                return earlier_summary, extra_tokens, False
            except Exception as exc:
                logger.debug(f"Deferred summarization failed for session {chat_session_id}: {exc}")
                return earlier_summary, summary_tokens, False

        (tool_calls, router_tokens), citations, (earlier_summary, summary_tokens, summary_updated) = await asyncio.gather(
            _maybe_route_tools(),
            asyncio.to_thread(search_guide_citations, content, 3),
            _maybe_summarize_older(),
        )

        for tc in tool_calls:
            tc_name = tc.get("name")
            tc_args = tc.get("arguments") if isinstance(tc.get("arguments"), dict) else {}
            if tc_name == "run_sql_query" and tc_args.get("sql"):
                if len(dataset_queries_to_run) < 3:
                    dataset_queries_to_run.append({"tool": "run_sql_query", **tc_args})
            elif tc_name == "query_dataset":
                if len(dataset_queries_to_run) < 3:
                    dataset_queries_to_run.append({"tool": "query_dataset", **tc_args})
            elif tc_name == "run_dataset_experiment":
                raw_exps = tc_args.get("experiments") or []
                for exp in raw_exps:
                    if isinstance(exp, str) and exp not in experiments_to_run:
                        experiments_to_run.append(exp)
            elif tc_name == "save_notebook_preference":
                pref = tc_args.get("preference")
                if isinstance(pref, str) and pref.strip() and not is_generic_notebook_instruction(pref):
                    new_preferences.append(pref.strip())
            elif tc_name == "remove_notebook_preference":
                match = tc_args.get("match")
                if isinstance(match, str) and match.strip():
                    removed_preferences.append(match.strip())
            elif tc_name == "set_project_task":
                pt = normalize_problem_type(tc_args.get("problem_type"))
                if pt:
                    task_updates["problem_type"] = pt
                tc_target = tc_args.get("target_column")
                if isinstance(tc_target, str) and tc_target.strip():
                    clean_target = tc_target.strip().lstrip("@")
                    available_cols = (
                        dataset_summary.get("column_names", [])
                        if isinstance(dataset_summary, dict)
                        else []
                    )
                    matched_col = next(
                        (c for c in available_cols if isinstance(c, str) and c.lower() == clean_target.lower()),
                        None,
                    )
                    if matched_col or not available_cols:
                        task_updates["target_column"] = matched_col or clean_target
            elif tc_name == "propose_notebook_generation":
                notebook_action_args = tc_args

        # Deterministic fallbacks if the LLM didn't emit tool calls (or provider doesn't support tools).
        if not task_updates:
            available_cols = (
                dataset_summary.get("column_names", [])
                if isinstance(dataset_summary, dict)
                else []
            )
            task_updates = detect_fallback_project_task(content, available_cols)
        if not experiments_to_run:
            experiments_to_run = detect_requested_experiments(content)
        if not dataset_queries_to_run and dataset_file_path and dataset_summary:
            dataset_queries_to_run = detect_fallback_dataset_queries(content, dataset_summary)
        # Always check notebook-action fallback when the LLM didn't call propose_notebook_generation,
        # even if save_notebook_preference DID fire (e.g. "Add that to next notebook").
        if not new_preferences or notebook_action_args is None:
            fb_pref, fb_propose = fallback_detect_notebook_preference(content)
            if not new_preferences and fb_pref and not is_generic_notebook_instruction(fb_pref):
                new_preferences.append(fb_pref)
            if notebook_action_args is None and fb_propose:
                concrete_focus = (
                    new_preferences[-1]
                    if new_preferences
                    else (
                        fb_pref
                        if fb_pref and not is_generic_notebook_instruction(fb_pref)
                        else None
                    )
                )
                notebook_action_args = {
                    "summary": (
                        f"Includes: {concrete_focus}"
                        if concrete_focus
                        else f"Ready to generate Notebook v{next_notebook_version}."
                    )
                }

        # Execute set_project_task tool if requested.
        if task_updates:
            updated_meta = await self._persist_project_task(project_id_val, task_updates)
            active_target = updated_meta.get("target_column")
            active_problem_type = updated_meta.get("problem_type")
            task_note = format_project_task_for_prompt(active_target, active_problem_type)
            if task_note:
                context = f"{context}\n\n{task_note}" if context else task_note
            assistant_metadata["project_task_updated"] = {
                "target_column": active_target,
                "problem_type": active_problem_type,
            }
            yield f"data: {json.dumps({'type': 'project_task_updated', 'target_column': active_target, 'problem_type': active_problem_type})}\n\n"

        # Execute save/remove project preference tools if requested.
        if new_preferences or removed_preferences:
            updated_prefs = await self._persist_project_preferences(
                project_id_val, new_preferences, removed_preferences
            )
            saved_preferences = updated_prefs
            assistant_metadata["preference_update"] = {
                "added": new_preferences,
                "removed": removed_preferences,
            }
            yield f"data: {json.dumps({'type': 'preference_saved', 'preferences': new_preferences, 'removed': removed_preferences, 'all_preferences': saved_preferences})}\n\n"

        # Execute query_dataset / run_sql_query tools if requested and dataset exists.
        if dataset_queries_to_run and dataset_file_path:
            for q_args in dataset_queries_to_run[:3]:
                try:
                    if q_args.get("tool") == "run_sql_query" and q_args.get("sql"):
                        query_payload = await run_sql_query_async(
                            file_path=dataset_file_path,
                            file_type=dataset_file_type,
                            sql=str(q_args["sql"]),
                            label=str(q_args["label"]) if q_args.get("label") else None,
                            pandas_code=str(q_args["pandas_code"]) if q_args.get("pandas_code") else None,
                            allowed_user_id=user_id,
                        )
                    else:
                        try:
                            safe_top_n = max(1, min(int(q_args.get("top_n") or 10), 20))
                        except (TypeError, ValueError):
                            safe_top_n = 10
                        query_payload = await run_dataset_query_async(
                            file_path=dataset_file_path,
                            file_type=dataset_file_type,
                            operation=str(q_args.get("operation") or "count"),
                            column=q_args.get("column"),
                            filters=q_args.get("filters"),
                            logic=str(q_args.get("logic") or "and"),
                            top_n=safe_top_n,
                            allowed_user_id=user_id,
                        )
                    query_text = format_dataset_query_for_prompt(query_payload)
                    if query_text:
                        experiment_context = (
                            f"{experiment_context}\n\n{query_text}"
                            if experiment_context
                            else query_text
                        )
                    compact = compact_query_payload_for_storage(query_payload)
                    if compact:
                        executed_query_payloads.append(compact)
                        yield f"data: {json.dumps({'type': 'dataset_query_results', 'payload': compact})}\n\n"
                except Exception as exc:
                    err_msg = f"Dataset query execution error: {exc}"
                    logger.warning(f"Dataset query failed for session {chat_session_id}: {exc}")
                    experiment_context = (
                        f"{experiment_context}\n\n=== DATASET QUERY ERROR ===\n{err_msg}"
                        if experiment_context
                        else f"=== DATASET QUERY ERROR ===\n{err_msg}"
                    )
            if executed_query_payloads:
                assistant_metadata["dataset_queries"] = executed_query_payloads

        # Execute run_dataset_experiment tool if requested and dataset exists.
        if experiments_to_run and dataset_file_path:
            yield f"data: {json.dumps({'type': 'experiment_status', 'status': 'running', 'experiments': experiments_to_run})}\n\n"
            try:
                exp_payload = await run_experiments_async(
                    file_path=dataset_file_path,
                    file_type=dataset_file_type,
                    experiments=experiments_to_run,
                    summary=dataset_summary,
                    prompt=content,
                    allowed_user_id=user_id,
                )
                exp_text = format_experiments_for_prompt(exp_payload)
                if exp_text:
                    experiment_context = (
                        f"{experiment_context}\n\n{exp_text}"
                        if experiment_context
                        else exp_text
                    )
                    assistant_metadata["experiment_results"] = exp_payload
                    yield f"data: {json.dumps({'type': 'experiment_results', 'payload': exp_payload})}\n\n"
            except Exception as exc:
                logger.warning(f"Experiment execution failed for session {chat_session_id}: {exc}")

        # Execute propose_notebook_generation tool if requested.
        if notebook_action_args is not None and dataset_file_path:
            action_payload = build_notebook_action_payload(
                next_version=next_notebook_version,
                preferences=saved_preferences,
                summary=notebook_action_args.get("summary"),
                title=notebook_action_args.get("title"),
                instructions=notebook_action_args.get("instructions"),
                target_column=notebook_action_args.get("target_column"),
                problem_type=notebook_action_args.get("problem_type"),
            )
            assistant_metadata["notebook_action"] = action_payload
            yield f"data: {json.dumps({'type': 'notebook_action', 'action': action_payload})}\n\n"

        preferences_context = format_preferences_for_prompt(saved_preferences) or None
        chat_messages, system_prompt = build_chat_messages(
            content,
            context,
            conversation_history,
            earlier_summary,
            rag_citations=citations,
            experiment_context=experiment_context,
            preferences_context=preferences_context,
        )
        if citations:
            public_sources = [
                {"doc_id": c["doc_id"], "title": c["title"], "score": c["score"]}
                for c in citations
                if c.get("doc_id")
            ]
            assistant_metadata["sources"] = public_sources
            yield f"data: {json.dumps({'type': 'sources', 'sources': public_sources})}\n\n"

        # Phase 2: stream from LLM with zero DB connections held open.
        accumulated_content = ""
        final_status = ChatMessageStatus.COMPLETED
        stream_error: Exception | None = None
        usage_out: dict = {}
        try:
            async for chunk in IFlowClient.generate_stream_async(
                system_prompt=system_prompt,
                usage_out=usage_out,
                temperature=0.65,
                messages=chat_messages,
                model=get_settings().iflow_chat_model,
                timeout=20.0,
                max_retries=1,
            ):
                accumulated_content += chunk
                yield f"data: {json.dumps({'type': 'delta', 'text': chunk})}\n\n"
        except asyncio.CancelledError:
            final_status = ChatMessageStatus.CANCELLED
            logger.info(f"Client cancelled LLM stream for session {chat_session_id}")
            raise
        except Exception as exc:
            stream_error = exc
            final_status = ChatMessageStatus.FAILED
            error_type = classify_error(exc)
            _, error_detail = ERROR_MAPPING[error_type]
            reason_line = f"⚠️ **Request failed ({error_type.value.replace('_', ' ')}):** {error_detail}"
            if not accumulated_content.strip():
                accumulated_content = reason_line
            logger.error(
                f"Error during LLM stream for session {chat_session_id} ({error_type.value}): {exc}",
                exc_info=True,
            )
            yield f"data: {json.dumps({'type': 'error', 'error_type': error_type.value, 'error': error_detail})}\n\n"
        finally:
            # Phase 3: always finalize the assistant placeholder and bill consumed tokens (including error/cancel).
            async def _finalize_stream() -> int:
                if usage_out.get("total_tokens"):
                    total_tokens = int(usage_out["total_tokens"]) + summary_tokens + router_tokens
                elif usage_out.get("prompt_tokens") or usage_out.get("completion_tokens"):
                    total_tokens = (
                        int(usage_out.get("prompt_tokens", 0))
                        + int(usage_out.get("completion_tokens", 0))
                        + summary_tokens
                        + router_tokens
                    )
                else:
                    prompt_text = system_prompt + "\n" + "\n".join(m["content"] for m in chat_messages)
                    prompt_tokens = await asyncio.to_thread(count_tokens, prompt_text)
                    response_tokens = (
                        await asyncio.to_thread(count_tokens, accumulated_content)
                        if accumulated_content
                        else 0
                    )
                    total_tokens = prompt_tokens + response_tokens + summary_tokens + router_tokens

                async with SessionLocal() as write_session:
                    if total_tokens > 0:
                        token_service = TokenService(write_session)
                        await token_service.increment_tokens(
                            user_id=user_id,
                            project_id=project_id,
                            tokens_used=total_tokens,
                            request_type=TokenRequestType.CHAT,
                        )

                    persisted_msg = await write_session.scalar(
                        select(ChatMessage).where(ChatMessage.message_id == assistant_message_id)
                    )
                    if persisted_msg:
                        persisted_msg.content = accumulated_content
                        persisted_msg.status = final_status
                        if assistant_metadata:
                            persisted_msg.metadata_json = dict(assistant_metadata)
                    else:
                        # Defensive fallback if placeholder was somehow removed
                        write_session.add(
                            ChatMessage(
                                message_id=assistant_message_id,
                                session_id=chat_session_id,
                                project_id=project_id,
                                seq_num=seq_base + 2,
                                role=ChatRole.ASSISTANT,
                                status=final_status,
                                content=accumulated_content,
                                metadata_json=dict(assistant_metadata) if assistant_metadata else None,
                            )
                        )

                    persisted_session = await write_session.scalar(
                        select(ChatSession).where(ChatSession.session_id == chat_session_id)
                    )
                    if persisted_session:
                        persisted_session.total_tokens_used += total_tokens
                        if summary_updated and earlier_summary is not None and total_messages > cached_summary_count:
                            persisted_session.summary = earlier_summary
                            persisted_session.summary_message_count = max(
                                0, total_messages - RECENT_MESSAGES_WINDOW
                            )

                    await write_session.commit()

                await invalidate_chat_cache(
                    session_id=chat_session_id,
                    project_id=project.project_id,
                    user_id=user_id,
                )
                return total_tokens

            total_billed = await asyncio.shield(_finalize_stream())

        if stream_error is None:
            logger.info(
                f"LLM streaming request: {total_billed} tokens "
                f"(source: {'provider' if usage_out else 'estimated'})"
            )
        yield "data: [DONE]\n\n"

    async def _get_conversation_context(
        self, chat_session: ChatSession, defer_summarize: bool = False
    ) -> tuple[list[dict], str | None, int, int, int, list[ChatMessage]]:
        # Use the maintained message_count counter instead of running SELECT COUNT(*) every turn.
        total_messages = chat_session.message_count or 0
        if total_messages == 0:
            total_messages = (
                await self.session.scalar(
                    select(func.count(ChatMessage.message_id)).where(
                        ChatMessage.session_id == chat_session.session_id
                    )
                )
                or 0
            )

        # Fetch only the most recent completed window using the composite index.
        recent_stmt = (
            select(ChatMessage)
            .where(
                ChatMessage.session_id == chat_session.session_id,
                ChatMessage.status == ChatMessageStatus.COMPLETED,
            )
            .order_by(ChatMessage.seq_num.desc(), ChatMessage.created_at.desc(), ChatMessage.message_id.desc())
            .limit(RECENT_MESSAGES_WINDOW)
        )
        recent_messages = list(reversed(list((await self.session.scalars(recent_stmt)).all())))

        earlier_summary = chat_session.summary
        summary_tokens = 0
        cached_count = chat_session.summary_message_count or 0
        unsummarized_older = max(0, total_messages - RECENT_MESSAGES_WINDOW - cached_count)
        pending_older_messages: list[ChatMessage] = []

        # Only invoke summary LLM when enough new messages have aged out of the recent window.
        if total_messages > SUMMARY_THRESHOLD and (
            earlier_summary is None or unsummarized_older >= RECENT_MESSAGES_WINDOW
        ):
            older_limit = max(0, total_messages - RECENT_MESSAGES_WINDOW - cached_count)
            if older_limit > 0:
                # Keyset range on seq_num instead of OFFSET cached_count.
                older_stmt = (
                    select(ChatMessage)
                    .where(
                        ChatMessage.session_id == chat_session.session_id,
                        ChatMessage.seq_num > cached_count,
                        ChatMessage.status == ChatMessageStatus.COMPLETED,
                    )
                    .order_by(ChatMessage.seq_num.asc(), ChatMessage.created_at.asc(), ChatMessage.message_id.asc())
                    .limit(older_limit)
                )
                older_messages = list((await self.session.scalars(older_stmt)).all())
                if defer_summarize:
                    # Release FOR UPDATE lock + DB connection before calling the external LLM.
                    pending_older_messages = older_messages
                else:
                    earlier_summary, summary_tokens = await summarize_messages(
                        older_messages,
                        existing_summary=earlier_summary,
                        session_id=chat_session.session_id,
                    )
                    if earlier_summary:
                        chat_session.summary = earlier_summary
                        chat_session.summary_message_count = total_messages - RECENT_MESSAGES_WINDOW

        conversation_history = build_conversation_history(recent_messages)
        return conversation_history, earlier_summary, summary_tokens, total_messages, cached_count, pending_older_messages

    async def _persist_project_preferences(
        self,
        project_id: UUID,
        new_preferences: list[str],
        removed_matches: list[str] | None = None,
    ) -> list[str]:
        """Merge/remove and persist remembered project preferences in project.metadata_json."""
        async with SessionLocal() as write_session:
            proj = await write_session.scalar(select(Project).where(Project.project_id == project_id))
            if not proj:
                return new_preferences
            existing_meta = dict(proj.metadata_json) if isinstance(proj.metadata_json, dict) else {}
            current_prefs = extract_preferences_from_metadata(existing_meta)
            if removed_matches:
                current_prefs = remove_preferences(current_prefs, removed_matches)
            merged = merge_preferences(current_prefs, new_preferences)
            existing_meta[PREFERENCES_METADATA_KEY] = merged
            proj.metadata_json = existing_meta
            await write_session.commit()
            return merged

    async def _persist_project_task(
        self,
        project_id: UUID,
        updates: dict[str, str],
    ) -> dict:
        """Persist target_column and/or problem_type overrides in project.metadata_json."""
        async with SessionLocal() as write_session:
            proj = await write_session.scalar(select(Project).where(Project.project_id == project_id))
            if not proj:
                return dict(updates)
            existing_meta = dict(proj.metadata_json) if isinstance(proj.metadata_json, dict) else {}
            if "target_column" in updates:
                existing_meta["target_column"] = updates["target_column"]
            if "problem_type" in updates:
                existing_meta["problem_type"] = updates["problem_type"]
            proj.metadata_json = existing_meta
            await write_session.commit()
            return existing_meta

    async def _get_dataset_context_and_generate(
        self,
        project_id: UUID,
        content: str,
        conversation_history: list[dict],
        earlier_summary: str | None,
        user_id: str | None = None,
    ) -> tuple[str, int]:
        dataset = await self._get_dataset_context(project_id)
        return await self._generate_response(
            content, dataset, conversation_history, earlier_summary, user_id=user_id
        )

    async def _get_dataset_context(self, project_id: UUID) -> Dataset | None:
        return await self.session.scalar(
            select(Dataset)
            .where(Dataset.project_id == project_id)
            .order_by(Dataset.uploaded_at.desc())
            .limit(1)
        )

    async def _generate_response(
        self,
        prompt: str,
        dataset: Dataset | None,
        conversation_history: list[dict],
        earlier_summary: str | None,
        user_id: str | None = None,
    ) -> tuple[str, int]:
        try:
            context = self._build_context_from_dataset(dataset) if (dataset and dataset.summary) else None

            experiment_context: str | None = None
            if dataset and dataset.file_path and dataset.summary:
                fallback_queries = detect_fallback_dataset_queries(prompt, dataset.summary)
                for q_args in fallback_queries[:3]:
                    try:
                        if q_args.get("tool") == "run_sql_query" and q_args.get("sql"):
                            qp = await run_sql_query_async(
                                file_path=dataset.file_path,
                                file_type=dataset.file_type,
                                sql=str(q_args["sql"]),
                                label=str(q_args["label"]) if q_args.get("label") else None,
                                pandas_code=str(q_args["pandas_code"]) if q_args.get("pandas_code") else None,
                                allowed_user_id=user_id,
                            )
                        else:
                            qp = await run_dataset_query_async(
                                file_path=dataset.file_path,
                                file_type=dataset.file_type,
                                operation=str(q_args.get("operation") or "count"),
                                column=q_args.get("column"),
                                filters=q_args.get("filters"),
                                logic=str(q_args.get("logic") or "and"),
                                allowed_user_id=user_id,
                            )
                        qt = format_dataset_query_for_prompt(qp)
                        if qt:
                            experiment_context = f"{experiment_context}\n\n{qt}" if experiment_context else qt
                    except Exception as exc:
                        logger.warning(f"Dataset query failed during non-stream chat: {exc}")

            requested_experiments = detect_requested_experiments(prompt)
            if requested_experiments and dataset and dataset.file_path:
                try:
                    exp_payload = await run_experiments_async(
                        file_path=dataset.file_path,
                        file_type=dataset.file_type,
                        experiments=requested_experiments,
                        summary=dataset.summary,
                        prompt=prompt,
                        allowed_user_id=user_id,
                    )
                    exp_text = format_experiments_for_prompt(exp_payload)
                    if exp_text:
                        experiment_context = f"{experiment_context}\n\n{exp_text}" if experiment_context else exp_text
                except Exception as exc:
                    logger.warning(f"Experiment execution failed during non-stream chat: {exc}")

            citations = await asyncio.to_thread(search_guide_citations, prompt, 3)
            chat_messages, system_prompt = build_chat_messages(
                prompt,
                context,
                conversation_history,
                earlier_summary,
                rag_citations=citations,
                experiment_context=experiment_context,
            )

            response, usage = await IFlowClient.generate_with_usage_async(
                system_prompt=system_prompt,
                temperature=0.65,
                messages=chat_messages,
                model=get_settings().iflow_chat_model,
                timeout=20.0,
                max_retries=1,
            )
            if usage and usage.get("total_tokens"):
                total_tokens = int(usage["total_tokens"])
            elif usage and (usage.get("prompt_tokens") or usage.get("completion_tokens")):
                total_tokens = int(usage.get("prompt_tokens", 0)) + int(usage.get("completion_tokens", 0))
            else:
                prompt_text = system_prompt + "\n" + "\n".join(m["content"] for m in chat_messages)
                prompt_tokens = await asyncio.to_thread(count_tokens, prompt_text)
                response_tokens = await asyncio.to_thread(count_tokens, response)
                total_tokens = prompt_tokens + response_tokens

            logger.info(
                f"LLM request: {total_tokens} tokens (source: {'provider' if usage else 'estimated'})"
            )

            return response, total_tokens
        except Exception as e:
            safe_raise_llm_error(e)
            raise  # unreachable; keeps type checker happy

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

        if schema_card := build_schema_card(summary):
            context_parts.append(schema_card)

        return "\n".join(context_parts)

    async def get_messages(
        self, session_id: UUID, user_id: str, limit: int, cursor: UUID | None
    ) -> tuple[list[ChatMessage], UUID | None, bool]:
        page_size = max(1, min(limit, MAX_CHAT_PAGE_SIZE))

        # Single joined query verifies ownership and fetches the page in one round-trip.
        stmt: Select[tuple[ChatMessage]] = (
            select(ChatMessage)
            .join(ChatSession, ChatMessage.session_id == ChatSession.session_id)
            .join(Project, ChatSession.project_id == Project.project_id)
            .where(ChatMessage.session_id == session_id, Project.user_id == user_id)
            .order_by(ChatMessage.seq_num.desc(), ChatMessage.created_at.desc(), ChatMessage.message_id.desc())
        )

        if cursor:
            cursor_row = (
                await self.session.execute(
                    select(ChatMessage.seq_num, ChatMessage.created_at, ChatMessage.message_id).where(
                        ChatMessage.message_id == cursor,
                        ChatMessage.session_id == session_id,
                    )
                )
            ).first()
            if cursor_row:
                cursor_seq, cursor_created_at, cursor_id = cursor_row
                if cursor_seq and cursor_seq > 0:
                    stmt = stmt.where(
                        or_(
                            ChatMessage.seq_num < cursor_seq,
                            and_(
                                ChatMessage.seq_num == cursor_seq,
                                ChatMessage.message_id < cursor_id,
                            ),
                        )
                    )
                else:
                    # Legacy tie-breaking fallback when seq_num was 0
                    stmt = stmt.where(
                        or_(
                            ChatMessage.created_at < cursor_created_at,
                            and_(
                                ChatMessage.created_at == cursor_created_at,
                                ChatMessage.message_id < cursor_id,
                            ),
                        )
                    )

        stmt = stmt.limit(page_size + 1)
        rows = list((await self.session.scalars(stmt)).all())

        if not rows and not cursor:
            # Disambiguate empty valid session vs unauthorized/missing session.
            exists_id = await self.session.scalar(
                select(ChatSession.session_id)
                .join(Project, ChatSession.project_id == Project.project_id)
                .where(ChatSession.session_id == session_id, Project.user_id == user_id)
            )
            if not exists_id:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")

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
            "message_count": session.message_count,
            "last_message_at": session.last_message_at,
            "project_metadata": session.project.metadata_json,
        }

    async def _get_or_create_session(
        self, project_id: UUID, session_id: UUID | None, for_update: bool = False
    ) -> ChatSession:
        if session_id:
            stmt = select(ChatSession).where(
                ChatSession.session_id == session_id,
                ChatSession.project_id == project_id,
            )
            if for_update:
                stmt = stmt.with_for_update()
            session = await self.session.scalar(stmt)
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
        # Deterministic lookup of the latest session for this project, verifying ownership in 1 query.
        chat_session_id = await self.session.scalar(
            select(ChatSession.session_id)
            .join(Project, ChatSession.project_id == Project.project_id)
            .where(ChatSession.project_id == project_id, Project.user_id == user_id)
            .order_by(ChatSession.created_at.desc(), ChatSession.session_id.desc())
            .limit(1)
        )
        if not chat_session_id:
            project_exists = await self.session.scalar(
                select(Project.project_id).where(Project.project_id == project_id, Project.user_id == user_id)
            )
            if not project_exists:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
            return [], None, False

        return await self.get_messages(chat_session_id, user_id, limit, cursor)
