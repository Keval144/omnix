import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from config import Settings
from services.token_service import TokenService, enforce_daily_token_quota

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_default_daily_token_quota_is_two_million():
    assert Settings.model_fields["daily_token_quota_per_user"].default == 2_000_000


@pytest.mark.asyncio
async def test_enforce_daily_token_quota_disabled_skips_db_query():
    session = AsyncMock()
    with patch("services.token_service.get_settings", return_value=SimpleNamespace(daily_token_quota_per_user=0)):
        await enforce_daily_token_quota(session, "user-123")
    session.scalar.assert_not_called()


@pytest.mark.asyncio
async def test_enforce_daily_token_quota_allows_under_limit():
    session = AsyncMock()
    session.scalar.return_value = 9_999
    with patch("services.token_service.get_settings", return_value=SimpleNamespace(daily_token_quota_per_user=10_000)):
        await enforce_daily_token_quota(session, "user-123")
    session.scalar.assert_awaited_once()


@pytest.mark.asyncio
async def test_enforce_daily_token_quota_blocks_with_429_when_exceeded():
    session = AsyncMock()
    session.scalar.return_value = 10_000
    with patch("services.token_service.get_settings", return_value=SimpleNamespace(daily_token_quota_per_user=10_000)):
        with pytest.raises(HTTPException) as exc_info:
            await enforce_daily_token_quota(session, "user-123")
    assert exc_info.value.status_code == 429


@pytest.mark.asyncio
async def test_token_service_is_daily_quota_exceeded_non_positive_quota():
    session = AsyncMock()
    service = TokenService(session)
    assert await service.is_daily_quota_exceeded("user-123", 0) is False
    assert await service.is_daily_quota_exceeded("user-123", -50) is False
    session.scalar.assert_not_called()


def test_removed_roadmap_files_and_dead_components_stay_deleted():
    assert not (REPO_ROOT / "docs" / "roadmap.html").exists()
    assert not (REPO_ROOT / "docs" / "new-roadmap.md").exists()
    assert not (REPO_ROOT / "docs" / "roadmap.md").exists()
    assert not (REPO_ROOT / "docs" / "complex-roadmap.md").exists()
    assert not (REPO_ROOT / "docs" / "deep-ml-and-rag-roadmap.md").exists()
    assert not (REPO_ROOT / "frontend" / "components" / "providers" / "smooth-scroll.tsx").exists()


def test_purged_pnpm_packages_stay_removed():
    pkg = json.loads((REPO_ROOT / "frontend" / "package.json").read_text(encoding="utf-8"))
    all_deps = set(pkg.get("dependencies", {}).keys()) | set(pkg.get("devDependencies", {}).keys())
    purged = {
        "lenis",
        "d3-geo",
        "@types/d3-geo",
        "topojson-client",
        "@types/topojson-client",
        "world-atlas",
        "@better-auth/cli",
    }
    assert purged.isdisjoint(all_deps), f"Purged packages still present: {purged & all_deps}"
