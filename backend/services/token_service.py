import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from config import get_settings
from models.token import TokenRequestType, TokenUsageLog, UserProjectToken

logger = logging.getLogger(__name__)


class TokenService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def increment_tokens(
        self,
        user_id: str,
        project_id: UUID,
        tokens_used: int,
        request_type: TokenRequestType = TokenRequestType.CHAT,
    ) -> UserProjectToken:
        bind = self.session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else ""

        if dialect_name == "postgresql":
            upsert_stmt = (
                pg_insert(UserProjectToken)
                .values(
                    user_id=user_id,
                    project_id=project_id,
                    total_tokens_used=tokens_used,
                )
                .on_conflict_do_update(
                    constraint="uq_user_project_tokens_user_project",
                    set_={
                        "total_tokens_used": UserProjectToken.total_tokens_used + tokens_used,
                        "last_updated": func.now(),
                    },
                )
                .returning(UserProjectToken)
            )
            token_record = await self.session.scalar(upsert_stmt)
        else:
            stmt = select(UserProjectToken).where(
                UserProjectToken.user_id == user_id,
                UserProjectToken.project_id == project_id,
            )
            token_record = await self.session.scalar(stmt)
            if token_record:
                token_record.total_tokens_used += tokens_used
            else:
                token_record = UserProjectToken(
                    user_id=user_id,
                    project_id=project_id,
                    total_tokens_used=tokens_used,
                )
                self.session.add(token_record)

        log_entry = TokenUsageLog(
            user_id=user_id,
            project_id=project_id,
            request_type=request_type,
            tokens_used=tokens_used,
        )
        self.session.add(log_entry)

        await self.session.flush()

        logger.info(
            f"User {user_id} project {project_id}: +{tokens_used} tokens "
            f"({request_type.value}), total: {token_record.total_tokens_used}"
        )

        return token_record

    async def get_user_total(self, user_id: str) -> int:
        stmt = select(UserProjectToken).where(UserProjectToken.user_id == user_id)
        records = await self.session.scalars(stmt)
        return sum(r.total_tokens_used for r in records.all())

    async def get_project_tokens(self, user_id: str, project_id: UUID) -> int:
        stmt = select(UserProjectToken).where(
            UserProjectToken.user_id == user_id,
            UserProjectToken.project_id == project_id,
        )
        record = await self.session.scalar(stmt)
        return record.total_tokens_used if record else 0

    async def get_all_user_tokens(self, user_id: str) -> list[UserProjectToken]:
        stmt = select(UserProjectToken).where(UserProjectToken.user_id == user_id)
        return list((await self.session.scalars(stmt)).all())

    async def get_user_daily_tokens(self, user_id: str, window_hours: int = 24) -> int:
        cutoff = datetime.now(UTC) - timedelta(hours=window_hours)
        stmt = select(func.coalesce(func.sum(TokenUsageLog.tokens_used), 0)).where(
            TokenUsageLog.user_id == user_id,
            TokenUsageLog.created_at >= cutoff,
        )
        return int(await self.session.scalar(stmt) or 0)

    async def is_daily_quota_exceeded(self, user_id: str, quota: int) -> bool:
        if quota <= 0:
            return False
        used = await self.get_user_daily_tokens(user_id)
        return used >= quota


async def enforce_daily_token_quota(session: AsyncSession, user_id: str) -> None:
    """Raise HTTP 429 when DAILY_TOKEN_QUOTA_PER_USER is enabled and exceeded."""
    quota = get_settings().daily_token_quota_per_user
    if quota <= 0:
        return
    if await TokenService(session).is_daily_quota_exceeded(user_id, quota):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily token quota exceeded. Please try again tomorrow.",
        )
