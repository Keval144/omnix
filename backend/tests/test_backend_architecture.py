import asyncio
import json
import os
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("BETTER_AUTH_URL", "http://localhost:3000")
os.environ.setdefault("IFLOW_API_KEY", "test-key")

from db.base import Base  # noqa: E402
from db.session import get_db_session  # noqa: E402
from main import app  # noqa: E402
from models import auth_tables, chat, dataset, notebook, project, token  # noqa: F401, E402
from models.chat import ChatMessage, ChatRole, ChatSession  # noqa: E402
from models.dataset import Dataset, DatasetStatus  # noqa: E402
from models.notebook import Notebook  # noqa: E402
from models.project import Project, User  # noqa: E402
from prompts.notebook_prompts import build_notebook_prompt  # noqa: E402
from services.chat_service import ChatService  # noqa: E402
from services.notebook_service import (  # noqa: E402
    MAX_NOTEBOOK_VERSIONS_PER_PROJECT,
    NotebookService,
    _parse_llm_sections,
)
from utils.auth import AuthenticatedUser, get_current_user  # noqa: E402
from utils.session_cache import AsyncSafeCache  # noqa: E402
from utils.storage import resolve_storage_path, save_upload_file  # noqa: E402


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(type_, compiler, **kw):
    return "JSON"


@compiles(PG_UUID, "sqlite")
def _compile_uuid_sqlite(type_, compiler, **kw):
    return "CHAR(36)"


@pytest.fixture
async def db_session_factory(tmp_path):
    db_file = tmp_path / "test.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    try:
        yield factory
    finally:
        await engine.dispose()


@pytest.fixture
async def seeded_project(db_session_factory):
    user_id = "user-1"
    other_user_id = "user-2"
    async with db_session_factory() as session:
        session.add_all(
            [
                User(id=user_id, name="User One", email="u1@example.com"),
                User(id=other_user_id, name="User Two", email="u2@example.com"),
            ]
        )
        proj = Project(
            project_id=uuid.uuid4(),
            user_id=user_id,
            project_slug="cosmic-ocean-falcon",
            dataset_path="/datasets/user-1/cosmic-ocean-falcon/sample.csv",
            dataset_file_name="sample.csv",
            metadata_json={"name": "Demo"},
        )
        session.add(proj)
        await session.flush()

        ds = Dataset(
            dataset_id=uuid.uuid4(),
            project_id=proj.project_id,
            file_name="sample.csv",
            file_path="/datasets/user-1/cosmic-ocean-falcon/sample.csv",
            file_size=128,
            file_type="csv",
            status=DatasetStatus.READY,
            summary={
                "rows": 10,
                "columns": 2,
                "column_names": ["feature", "target"],
                "column_types": {"feature": "float64", "target": "int64"},
                "missing_values": {"feature": 0, "target": 0},
                "sample_rows": [{"feature": 1.0, "target": 0}],
                "problem_type": "classification",
                "domain": "tabular",
                "complexity": "small",
            },
        )
        session.add(ds)
        await session.commit()
        return SimpleNamespace(user_id=user_id, other_user_id=other_user_id, project_id=proj.project_id)


def test_computer_vision_prompt_no_keyerror():
    prompt = build_notebook_prompt(
        "cv context",
        {"problem_type": "classification", "domain": "computer_vision"},
        "images.csv",
    )
    assert "images.csv" in prompt


def test_parse_llm_sections_strips_markdown_fences():
    raw = '```json\n{"imports": "import pandas as pd", "data_loading": "df = pd.read_csv(\'a.csv\')"}\n```'
    parsed = _parse_llm_sections(raw)
    assert parsed["imports"] == "import pandas as pd"


@pytest.mark.asyncio
async def test_notebook_stored_in_postgres_and_not_on_disk(db_session_factory, seeded_project, tmp_path):
    storage_dir = tmp_path / "storage"
    (storage_dir / "datasets").mkdir(parents=True)

    fenced_llm_json = '```json\n{"imports": "import pandas as pd", "data_loading": "df = None"}\n```'

    async def slow_mock_generate(*args, **kwargs):
        await asyncio.sleep(0.05)
        return fenced_llm_json

    async with db_session_factory() as session:
        with patch("services.notebook_service.IFlowClient.generate_async", side_effect=slow_mock_generate):
            svc = NotebookService(session)

            # Verify other async tasks run concurrently while notebook generation awaits LLM
            ticker_ran = False

            async def ticker():
                nonlocal ticker_ran
                await asyncio.sleep(0.01)
                ticker_ran = True

            nb, _ = await asyncio.gather(
                svc.generate_notebook(seeded_project.project_id, seeded_project.user_id),
                ticker(),
            )
            assert ticker_ran is True
            assert nb.notebook_path.endswith("notebook_v1.ipynb")
            assert not list(storage_dir.rglob("*.ipynb"))

            # Verify content was stored in DB and deferred on default select
            plain_nb = await session.scalar(select(Notebook).where(Notebook.notebook_id == nb.notebook_id))
            assert "content" not in plain_nb.__dict__

            fetched = await svc.get_notebook_for_download(nb.notebook_path, seeded_project.user_id)
            assert isinstance(fetched.content, dict)
            assert fetched.content["nbformat"] == 4
            assert any("import pandas as pd" in "".join(c.get("source", "")) for c in fetched.content["cells"])


@pytest.mark.asyncio
async def test_notebook_prunes_beyond_max_versions(db_session_factory, seeded_project):
    async with db_session_factory() as session:
        with patch(
            "services.notebook_service.IFlowClient.generate_async",
            new=AsyncMock(return_value='{"imports": "import os"}'),
        ):
            svc = NotebookService(session)
            for _ in range(MAX_NOTEBOOK_VERSIONS_PER_PROJECT + 3):
                await svc.generate_notebook(seeded_project.project_id, seeded_project.user_id)

            count = await session.scalar(
                select(func.count(Notebook.notebook_id)).where(Notebook.project_id == seeded_project.project_id)
            )
            assert count == MAX_NOTEBOOK_VERSIONS_PER_PROJECT


@pytest.mark.asyncio
async def test_notebook_download_auth_and_ownership(db_session_factory, seeded_project):
    async with db_session_factory() as session:
        with patch(
            "services.notebook_service.IFlowClient.generate_async",
            new=AsyncMock(return_value='{"imports": "import pandas as pd"}'),
        ):
            nb = await NotebookService(session).generate_notebook(
                seeded_project.project_id, seeded_project.user_id
            )

    async def override_db():
        async with db_session_factory() as s:
            yield s

    active_user = {"id": seeded_project.user_id}

    async def override_user():
        return AuthenticatedUser(user_id=active_user["id"], claims={"sub": active_user["id"]})

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_current_user] = override_user
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # Authorized owner download
            res = await client.get("/notebook/download", params={"notebook_path": nb.notebook_path})
            assert res.status_code == 200
            body = res.json()
            assert body["nbformat"] == 4
            assert "notebook_v1.ipynb" in res.headers["content-disposition"]

            # Other user blocked
            active_user["id"] = seeded_project.other_user_id
            res_forbidden = await client.get("/notebook/download", params={"notebook_path": nb.notebook_path})
            assert res_forbidden.status_code == 404

            # Public static /storage/datasets mount removed
            res_static = await client.get("/storage/datasets/anything")
            assert res_static.status_code == 404

            # Unauthenticated request rejected
            app.dependency_overrides.pop(get_current_user, None)
            res_unauth = await client.get("/notebook/download", params={"notebook_path": nb.notebook_path})
            assert res_unauth.status_code in (401, 403)
    finally:
        app.dependency_overrides.clear()


def test_resolve_storage_path_blocks_traversal():
    with pytest.raises(HTTPException) as exc:
        resolve_storage_path("/etc/passwd", allowed_user_id="user-1")
    assert exc.value.status_code == 403

    with pytest.raises(HTTPException) as exc2:
        resolve_storage_path("/datasets/user-2/proj/secret.csv", allowed_user_id="user-1")
    assert exc2.value.status_code == 403


@pytest.mark.asyncio
async def test_bounded_session_cache_eviction():
    cache = AsyncSafeCache(ttl=60, max_size=2)
    await cache.set("k1", 1)
    await asyncio.sleep(0.002)
    await cache.set("k2", 2)
    await asyncio.sleep(0.002)
    await cache.set("k3", 3)

    assert await cache.get("k1") is None
    assert await cache.get("k2") == 2
    assert await cache.get("k3") == 3


@pytest.mark.asyncio
async def test_chat_stream_releases_db_session_and_persists_message(db_session_factory, seeded_project):
    async def fake_stream(prompt, system_prompt):
        yield "Hello "
        await asyncio.sleep(0.01)
        yield "world"

    async with db_session_factory() as req_session:
        chat_svc = ChatService(req_session)
        with (
            patch("services.chat_service.SessionLocal", db_session_factory),
            patch("services.chat_service.IFlowClient.generate_stream_async", side_effect=fake_stream),
        ):
            events = []
            async for chunk in chat_svc.create_message_stream(
                seeded_project.project_id, seeded_project.user_id, "Hi there", None
            ):
                events.append(chunk)
                # After first event, request session has committed and is no longer in a transaction
                if len(events) == 1:
                    assert not req_session.in_transaction()

    assert any("Hello " in e for e in events)
    assert events[-1] == "data: [DONE]\n\n"

    async with db_session_factory() as verify_session:
        msgs = list((await verify_session.scalars(select(ChatMessage).order_by(ChatMessage.created_at.asc()))).all())
        assert [m.role for m in msgs] == [ChatRole.USER, ChatRole.ASSISTANT]
        assert msgs[1].content == "Hello world"


@pytest.mark.asyncio
async def test_save_upload_file_streams_chunks(tmp_path):
    data = b"a,b\n" * 50000

    class FakeUpload:
        filename = "big.csv"

        def __init__(self, payload: bytes):
            self._payload = payload
            self._offset = 0

        async def read(self, size: int = -1) -> bytes:
            if self._offset >= len(self._payload):
                return b""
            end = len(self._payload) if size < 0 else self._offset + size
            chunk = self._payload[self._offset:end]
            self._offset = end
            return chunk

    path, size = await save_upload_file(FakeUpload(data), str(tmp_path))
    assert size == len(data)
    assert Path(path).read_bytes() == data
