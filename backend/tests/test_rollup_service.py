from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from services.rollup_service import (
    compute_hourly_rollup,
    floor_to_hour,
    refresh_recent_rollups,
    upsert_hourly_rollup,
)


def test_floor_to_hour_normalizes_timezone_and_minutes():
    dt = datetime(2026, 12, 29, 14, 42, 19, 123456, tzinfo=UTC)
    floored = floor_to_hour(dt)
    assert floored == datetime(2026, 12, 29, 14, 0, 0, 0, tzinfo=UTC)

    naive = datetime(2026, 12, 29, 9, 15, 30)
    assert floor_to_hour(naive) == datetime(2026, 12, 29, 9, 0, 0, 0, tzinfo=UTC)


@pytest.mark.asyncio
async def test_compute_hourly_rollup_returns_aggregates():
    session = AsyncMock()
    exec_result = MagicMock()
    exec_result.one.return_value = (42_500, 17, 6)
    session.execute.return_value = exec_result

    bucket = datetime(2026, 12, 29, 10, 23, tzinfo=UTC)
    data = await compute_hourly_rollup(session, bucket)

    assert data == {
        "bucket_hour": datetime(2026, 12, 29, 10, 0, tzinfo=UTC),
        "total_tokens": 42_500,
        "total_requests": 17,
        "active_users": 6,
    }


@pytest.mark.asyncio
async def test_upsert_hourly_rollup_sqlite_branch():
    session = AsyncMock()
    session.get_bind = MagicMock(return_value=SimpleNamespace(dialect=SimpleNamespace(name="sqlite")))
    exec_result = MagicMock()
    exec_result.one.return_value = (1200, 4, 2)
    session.execute.return_value = exec_result
    session.get.return_value = None

    rec = await upsert_hourly_rollup(session, datetime(2026, 12, 29, 11, 5, tzinfo=UTC))
    assert rec.total_tokens == 1200
    assert rec.total_requests == 4
    assert rec.active_users == 2
    session.add.assert_called_once()
    session.flush.assert_awaited_once()


@pytest.mark.asyncio
async def test_refresh_recent_rollups_updates_requested_hours():
    session = AsyncMock()
    session.get_bind = MagicMock(return_value=SimpleNamespace(dialect=SimpleNamespace(name="sqlite")))
    exec_result = MagicMock()
    exec_result.one.return_value = (0, 0, 0)
    session.execute.return_value = exec_result
    session.get.return_value = None

    updated = await refresh_recent_rollups(session, hours=3)
    assert updated == 3
    assert session.flush.await_count == 3
