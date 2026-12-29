"""Hourly usage rollup service for background workers and fast admin analytics."""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from models.hourly_rollup import HourlyUsageRollup
from models.token import TokenUsageLog

logger = logging.getLogger(__name__)


def floor_to_hour(dt: datetime) -> datetime:
    utc_dt = dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)
    return utc_dt.replace(minute=0, second=0, microsecond=0)


async def compute_hourly_rollup(
    session: AsyncSession,
    bucket_hour: datetime,
) -> dict[str, int | datetime]:
    start = floor_to_hour(bucket_hour)
    end = start + timedelta(hours=1)

    stmt = select(
        func.coalesce(func.sum(TokenUsageLog.tokens_used), 0),
        func.count(TokenUsageLog.id),
        func.count(func.distinct(TokenUsageLog.user_id)),
    ).where(
        TokenUsageLog.created_at >= start,
        TokenUsageLog.created_at < end,
    )
    row = (await session.execute(stmt)).one()
    return {
        "bucket_hour": start,
        "total_tokens": int(row[0] or 0),
        "total_requests": int(row[1] or 0),
        "active_users": int(row[2] or 0),
    }


async def upsert_hourly_rollup(
    session: AsyncSession,
    bucket_hour: datetime,
) -> HourlyUsageRollup:
    data = await compute_hourly_rollup(session, bucket_hour)
    bind = session.get_bind()
    dialect = bind.dialect.name if bind is not None else ""

    if dialect == "postgresql":
        stmt = (
            pg_insert(HourlyUsageRollup)
            .values(**data)
            .on_conflict_do_update(
                index_elements=["bucket_hour"],
                set_={
                    "total_tokens": data["total_tokens"],
                    "total_requests": data["total_requests"],
                    "active_users": data["active_users"],
                    "updated_at": func.now(),
                },
            )
            .returning(HourlyUsageRollup)
        )
        record = await session.scalar(stmt)
    else:
        record = await session.get(HourlyUsageRollup, data["bucket_hour"])
        if record is None:
            record = HourlyUsageRollup(**data)
            session.add(record)
        else:
            record.total_tokens = data["total_tokens"]
            record.total_requests = data["total_requests"]
            record.active_users = data["active_users"]

    await session.flush()
    return record


async def refresh_recent_rollups(session: AsyncSession, hours: int = 24) -> int:
    """Recompute the last `hours` hourly buckets (safe & idempotent for cron/workers)."""
    now_hour = floor_to_hour(datetime.now(UTC))
    count = 0
    for offset in range(max(1, hours)):
        await upsert_hourly_rollup(session, now_hour - timedelta(hours=offset))
        count += 1
    logger.info("Refreshed %d hourly usage rollups", count)
    return count
