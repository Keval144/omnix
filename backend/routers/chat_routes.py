from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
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
from utils.auth import AuthenticatedUser, get_current_user
from utils.chat_cache import (
    get_cached_project_messages,
    get_cached_session_messages,
    invalidate_chat_cache,
    set_cached_project_messages,
    set_cached_session_messages,
)
from utils.session_cache import (
    delete_session_info_cached,
    get_session_info_cached,
    set_session_info_cached,
)

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/message", status_code=status.HTTP_201_CREATED)
async def post_message(
    payload: ChatMessageCreate,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict:
    chat_service = ChatService(session)
    chat_session, user_message, assistant_message = await chat_service.create_message(
        payload.project_id,
        current_user.user_id,
        payload.content,
        payload.session_id,
        payload.client_message_id,
    )
    await delete_session_info_cached(f"{chat_session.session_id}:{current_user.user_id}")
    await invalidate_chat_cache(
        session_id=chat_session.session_id,
        project_id=payload.project_id,
        user_id=current_user.user_id,
    )
    return {
        "session_id": chat_session.session_id,
        "messages": [
            ChatMessageResponse.model_validate(user_message),
            ChatMessageResponse.model_validate(assistant_message),
        ],
    }


@router.post("/message/stream")
async def post_message_stream(
    payload: ChatMessageCreate,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    chat_service = ChatService(session)
    if payload.session_id:
        await delete_session_info_cached(f"{payload.session_id}:{current_user.user_id}")
    return StreamingResponse(
        chat_service.create_message_stream(
            payload.project_id,
            current_user.user_id,
            payload.content,
            payload.session_id,
            payload.client_message_id,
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
    # Serve first page from Redis hot cache when available (ownership already encoded by session_id + DB check on miss).
    # For safety, only read session cache after ownership check via cached session_info or project cache.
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
