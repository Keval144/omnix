import asyncio
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from constants import DEFAULT_CHAT_PAGE_SIZE
from db.session import get_db_session
from schemas.chat_schema import (
    ChatMessageCreate,
    ChatMessagePage,
    ChatMessageResponse,
    ChatSessionInfoResponse,
    ChatSessionResponse,
)
from services.chat_service import ChatService
from services.token_service import enforce_daily_token_quota
from utils.auth import AuthenticatedUser, get_current_user
from utils.chat_cache import (
    get_cached_project_messages,
    get_cached_session_messages,
    set_cached_project_messages,
    set_cached_session_messages,
)
from utils.rate_limiter import rate_limit_dependency
from utils.session_cache import (
    delete_session_info_cached,
    get_session_info_cached,
    set_session_info_cached,
)

router = APIRouter(prefix="/chat", tags=["chat"])
_chat_rate_limit = rate_limit_dependency("chat", rate=30, per=60)
_SSE_HEARTBEAT_SECONDS = 15.0


async def _with_sse_heartbeat(
    source_gen,
    request: Request | None = None,
    interval: float = _SSE_HEARTBEAT_SECONDS,
):
    """Emit ': ping' SSE comments during idle gaps and abort promptly on client disconnect."""
    iterator = source_gen.__aiter__()
    pending: asyncio.Task | None = None
    poll_timeout = min(interval, 2.0) if request is not None else interval
    idle_elapsed = 0.0
    try:
        while True:
            if request is not None:
                try:
                    if await request.is_disconnected():
                        break
                except Exception:
                    # Fallback safely if request transport doesn't expose disconnect state.
                    pass
            if pending is None:
                pending = asyncio.create_task(iterator.__anext__())
            done, _ = await asyncio.wait({pending}, timeout=poll_timeout)
            if not done:
                idle_elapsed += poll_timeout
                if idle_elapsed >= interval:
                    idle_elapsed = 0.0
                    yield ": ping\n\n"
                continue
            idle_elapsed = 0.0
            try:
                chunk = pending.result()
            except StopAsyncIteration:
                pending = None
                break
            pending = None
            yield chunk
    finally:
        if pending is not None and not pending.done():
            pending.cancel()
            try:
                await pending
            except (asyncio.CancelledError, StopAsyncIteration):
                pass
        if hasattr(iterator, "aclose"):
            await iterator.aclose()


@router.post(
    "/message",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_chat_rate_limit)],
)
async def post_message(
    payload: ChatMessageCreate,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict:
    await enforce_daily_token_quota(session, current_user.user_id)
    chat_service = ChatService(session)
    chat_session, user_message, assistant_message = await chat_service.create_message(
        payload.project_id,
        current_user.user_id,
        payload.content,
        payload.session_id,
        payload.client_message_id,
    )
    await delete_session_info_cached(f"{chat_session.session_id}:{current_user.user_id}")
    return {
        "session_id": chat_session.session_id,
        "messages": [
            ChatMessageResponse.model_validate(user_message),
            ChatMessageResponse.model_validate(assistant_message),
        ],
    }


@router.post(
    "/message/stream",
    dependencies=[Depends(_chat_rate_limit)],
)
async def post_message_stream(
    request: Request,
    payload: ChatMessageCreate,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    await enforce_daily_token_quota(session, current_user.user_id)
    chat_service = ChatService(session)
    if payload.session_id:
        await delete_session_info_cached(f"{payload.session_id}:{current_user.user_id}")
    return StreamingResponse(
        _with_sse_heartbeat(
            chat_service.create_message_stream(
                payload.project_id,
                current_user.user_id,
                payload.content,
                payload.session_id,
                payload.client_message_id,
            ),
            request=request,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/messages", response_model=ChatMessagePage)
async def get_messages(
    session_id: UUID,
    cursor: UUID | None = Query(default=None),
    limit: int = Query(default=DEFAULT_CHAT_PAGE_SIZE, ge=1, le=100),
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ChatMessagePage:
    if cursor is None:
        # Read from Redis hot cache only after ownership is confirmed via cached session_info.
        cached_owner_info = await get_session_info_cached(f"{session_id}:{current_user.user_id}")
        if cached_owner_info is not None:
            cached_page = await get_cached_session_messages(session_id, limit)
            if cached_page is not None:
                return ChatMessagePage(**cached_page)

    items, next_cursor, has_more = await ChatService(session).get_messages(
        session_id, current_user.user_id, limit, cursor
    )
    page = ChatMessagePage(
        items=[ChatMessageResponse.model_validate(item) for item in items],
        next_cursor=next_cursor,
        has_more=has_more,
    )
    if cursor is None:
        await set_cached_session_messages(session_id, limit, page.model_dump(mode="json"))
    return page


@router.get("/session/{session_id}", response_model=ChatSessionResponse)
async def get_session(
    session_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ChatSessionResponse:
    chat_session = await ChatService(session).get_session(session_id, current_user.user_id)
    return ChatSessionResponse.model_validate(chat_session)


@router.get("/session-info/{session_id}", response_model=ChatSessionInfoResponse)
async def get_session_info(
    session_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ChatSessionInfoResponse:
    cache_key = f"{session_id}:{current_user.user_id}"
    cached = await get_session_info_cached(cache_key)
    if cached is not None:
        return cached if isinstance(cached, ChatSessionInfoResponse) else ChatSessionInfoResponse(**cached)

    info = await ChatService(session).get_session_info(session_id, current_user.user_id)
    response = ChatSessionInfoResponse(**info)
    await set_session_info_cached(cache_key, response)
    return response


@router.get("/history", response_model=ChatMessagePage)
async def get_chat_history(
    project_id: UUID,
    cursor: UUID | None = Query(default=None),
    limit: int = Query(default=DEFAULT_CHAT_PAGE_SIZE, ge=1, le=100),
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ChatMessagePage:
    if cursor is None:
        cached = await get_cached_project_messages(project_id, current_user.user_id, limit)
        if cached is not None:
            return ChatMessagePage(**cached)

    items, next_cursor, has_more = await ChatService(session).get_messages_by_project(
        project_id, current_user.user_id, limit, cursor
    )
    page = ChatMessagePage(
        items=[ChatMessageResponse.model_validate(item) for item in items],
        next_cursor=next_cursor,
        has_more=has_more,
    )
    if cursor is None:
        await set_cached_project_messages(project_id, current_user.user_id, limit, page.model_dump(mode="json"))
    return page
