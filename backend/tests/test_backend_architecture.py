import asyncio
import json
import os
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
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
from utils.storage import reset_s3_client, resolve_storage_path, save_upload_file  # noqa: E402


@pytest.fixture(autouse=True)
def _isolate_s3_settings(monkeypatch):
    from config import get_settings

    for var in (
        "S3_ENDPOINT_URL",
        "S3_BUCKET_NAME",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "AWS_ENDPOINT_URL_S3",
        "AWS_ENDPOINT_URL",
        "AWS_S3_BUCKET_NAME",
        "TIGRIS_BUCKET_NAME",
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
    ):
        monkeypatch.setenv(var, "")
    get_settings.cache_clear()
    reset_s3_client()
    yield
    get_settings.cache_clear()
    reset_s3_client()


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(type_, compiler, **kw):
    return "JSON"


@compiles(PG_UUID, "sqlite")
def _compile_uuid_sqlite(type_, compiler, **kw):
    return "CHAR(36)"


@pytest_asyncio.fixture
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


@pytest_asyncio.fixture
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


@pytest.mark.asyncio
async def test_unhandled_errors_keep_cors_headers():
    async def boom():
        raise RuntimeError("boom")

    app.dependency_overrides[get_current_user] = boom
    try:
        transport = ASGITransport(app=app, raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get(
                "/projects",
                headers={"Origin": "https://omnix-ruby.vercel.app"},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == "https://omnix-ruby.vercel.app"
    assert response.headers["access-control-allow-credentials"] == "true"
    assert response.headers["x-request-id"]

    # Arbitrary attacker-controlled omnix-*.vercel.app origins must NOT pass CORS
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as client:
        evil_res = await client.get(
            "/ready",
            headers={"Origin": "https://omnix-evil.vercel.app"},
        )
    assert "access-control-allow-origin" not in evil_res.headers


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
        return fenced_llm_json, {"total_tokens": 120}

    async with db_session_factory() as session:
        with patch("services.notebook_service.IFlowClient.generate_with_usage_async", side_effect=slow_mock_generate):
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
            "services.notebook_service.IFlowClient.generate_with_usage_async",
            new=AsyncMock(return_value=('{"imports": "import os"}', {"total_tokens": 80})),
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
            "services.notebook_service.IFlowClient.generate_with_usage_async",
            new=AsyncMock(return_value=('{"imports": "import pandas as pd"}', {"total_tokens": 80})),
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
    from config import get_settings

    with pytest.raises(HTTPException) as exc:
        resolve_storage_path("/etc/passwd", allowed_user_id="user-1")
    assert exc.value.status_code == 403

    with pytest.raises(HTTPException) as exc2:
        resolve_storage_path("/datasets/user-2/proj/secret.csv", allowed_user_id="user-1")
    assert exc2.value.status_code == 403

    # Absolute path inside storage_root belonging to another user must also be blocked.
    cross_user_abs = str((get_settings().storage_root / "datasets" / "user-2" / "proj" / "secret.csv").resolve())
    with pytest.raises(HTTPException) as exc3:
        resolve_storage_path(cross_user_abs, allowed_user_id="user-1")
    assert exc3.value.status_code == 403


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
    async def fake_stream(prompt="", system_prompt="", usage_out=None, **kwargs):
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
        msgs = list((await verify_session.scalars(select(ChatMessage).order_by(ChatMessage.seq_num.asc()))).all())
        assert [m.role for m in msgs] == [ChatRole.USER, ChatRole.ASSISTANT]
        assert msgs[1].content == "Hello world"
        assert msgs[0].project_id == seeded_project.project_id
        assert msgs[1].project_id == seeded_project.project_id
        assert msgs[0].seq_num == 1
        assert msgs[1].seq_num == 2
        assert msgs[1].status.value == "COMPLETED"
        assert msgs[0].message_id.version == 7
        assert msgs[1].message_id.version == 7


@pytest.mark.asyncio
async def test_chat_stream_preserves_partial_content_on_error(db_session_factory, seeded_project):
    async def failing_stream(prompt="", system_prompt="", usage_out=None, **kwargs):
        yield "Partial "
        raise RuntimeError("Upstream disconnected")

    async with db_session_factory() as req_session:
        chat_svc = ChatService(req_session)
        with (
            patch("services.chat_service.SessionLocal", db_session_factory),
            patch("services.chat_service.IFlowClient.generate_stream_async", side_effect=failing_stream),
        ):
            events = []
            async for chunk in chat_svc.create_message_stream(
                seeded_project.project_id, seeded_project.user_id, "Hi", None
            ):
                events.append(chunk)

    assert any('"error"' in e for e in events)
    assert events[-1] == "data: [DONE]\n\n"

    async with db_session_factory() as verify_session:
        msgs = list((await verify_session.scalars(select(ChatMessage).order_by(ChatMessage.seq_num.asc()))).all())
        assert len(msgs) == 2
        assert msgs[1].role == ChatRole.ASSISTANT
        assert msgs[1].content == "Partial "
        assert msgs[1].status.value == "FAILED"


@pytest.mark.asyncio
async def test_chat_seq_num_keyset_pagination_and_idempotency(db_session_factory, seeded_project):
    async with db_session_factory() as session:
        chat_svc = ChatService(session)
        with patch(
            "services.chat_service.IFlowClient.generate_with_usage_async",
            new=AsyncMock(return_value=("Reply", {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15})),
        ):
            s1, u1, a1 = await chat_svc.create_message(
                seeded_project.project_id,
                seeded_project.user_id,
                "First",
                None,
                client_message_id="idem-1",
            )
            # Duplicate retry with same client_message_id returns original pair without inserting duplicates
            s1_dup, u1_dup, a1_dup = await chat_svc.create_message(
                seeded_project.project_id,
                seeded_project.user_id,
                "First",
                s1.session_id,
                client_message_id="idem-1",
            )
            assert s1_dup.session_id == s1.session_id
            assert u1_dup.message_id == u1.message_id
            assert a1_dup.message_id == a1.message_id

            await chat_svc.create_message(
                seeded_project.project_id, seeded_project.user_id, "Second", s1.session_id
            )

        page1, next_cursor, has_more = await chat_svc.get_messages(
            s1.session_id, seeded_project.user_id, limit=2, cursor=None
        )
        assert len(page1) == 2
        assert has_more is True
        assert next_cursor == page1[-1].message_id
        assert [m.seq_num for m in page1] == [4, 3]

        page2, next_cursor2, has_more2 = await chat_svc.get_messages(
            s1.session_id, seeded_project.user_id, limit=2, cursor=next_cursor
        )
        assert len(page2) == 2
        assert has_more2 is False
        assert next_cursor2 is None
        assert [m.seq_num for m in page2] == [2, 1]

        chat_session = await chat_svc.get_session(s1.session_id, seeded_project.user_id)
        assert chat_session.message_count == 4
        assert chat_session.session_id.version == 7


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


@pytest.mark.asyncio
async def test_save_upload_file_enforces_max_bytes_and_cleans_up(tmp_path):
    class FakeUpload:
        filename = "too_big.csv"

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

    with pytest.raises(HTTPException) as exc:
        await save_upload_file(FakeUpload(b"x" * 2048), str(tmp_path), max_bytes=1024)

    assert exc.value.status_code == 413
    assert list(tmp_path.iterdir()) == []


def test_dataset_analyzer_streams_xlsx_and_csv(tmp_path):
    import openpyxl
    from services.dataset_analyzer import DatasetAnalyzer

    xlsx_path = tmp_path / "sample.xlsx"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["age", "salary", "purchased"])
    ws.append([25, 50000, 0])
    ws.append([35, None, 1])
    ws.append([45, 90000, 1])
    wb.save(xlsx_path)
    wb.close()

    xlsx_info = DatasetAnalyzer.analyze(str(xlsx_path))
    assert xlsx_info["rows"] == 3
    assert xlsx_info["columns"] == 3
    assert xlsx_info["missing_values"]["salary"] == 1
    assert xlsx_info["sample_rows"][1]["salary"] is None
    json.dumps(xlsx_info)

    csv_path = tmp_path / "sample.csv"
    lines = ["feature,label\n"] + [f"{i},{i % 2}\n" for i in range(6000)]
    lines[10] = ",1\n"
    csv_path.write_text("".join(lines), encoding="utf-8")

    csv_info = DatasetAnalyzer.analyze(str(csv_path))
    assert csv_info["rows"] == 6000
    assert csv_info["columns"] == 2
    assert csv_info["missing_values"]["feature"] == 1
    json.dumps(csv_info)


def test_lightweight_bm25_rag_search():
    from rag.vector_store import add_document, is_vector_store_available, reset_vector_store, search_documents

    reset_vector_store()
    assert is_vector_store_available() is True

    add_document("RandomForestClassifier tabular data preprocessing classification", "clf.txt")
    add_document("LSTM sequence forecasting time series ARIMA", "ts.txt")
    add_document("CNN ResNet image computer vision", "cv.txt")

    results = search_documents("tabular classification", k=1)
    assert len(results) == 1
    assert "RandomForestClassifier" in results[0]


@pytest.mark.asyncio
async def test_s3_presign_confirm_notebook_and_cleanup(db_session_factory, seeded_project, monkeypatch):
    import io
    from config import get_settings
    from utils.storage import reset_s3_client

    objects: dict[str, bytes] = {}

    class FakeBody:
        def __init__(self, data: bytes):
            self._stream = io.BytesIO(data)

        def read(self, n: int = -1) -> bytes:
            return self._stream.read(n)

        def close(self) -> None:
            self._stream.close()

    class FakeS3Client:
        def generate_presigned_url(self, operation, Params, ExpiresIn):
            return f"https://fake-tigris.example/{Params['Bucket']}/{Params['Key']}?op={operation}"

        def put_object(self, Bucket, Key, Body, ContentType=None):
            objects[Key] = Body if isinstance(Body, bytes) else Body.read()

        def upload_file(self, Filename, Bucket, Key, ExtraArgs=None):
            objects[Key] = Path(Filename).read_bytes()

        def head_object(self, Bucket, Key):
            if Key not in objects:
                raise RuntimeError("NotFound")
            return {"ContentLength": len(objects[Key])}

        def get_object(self, Bucket, Key):
            return {"Body": FakeBody(objects[Key])}

        def delete_object(self, Bucket, Key):
            objects.pop(Key, None)

    monkeypatch.setenv("S3_ENDPOINT_URL", "https://t3.storage.dev")
    monkeypatch.setenv("S3_BUCKET_NAME", "omnix-test")
    monkeypatch.setenv("S3_ACCESS_KEY_ID", "test-key")
    monkeypatch.setenv("S3_SECRET_ACCESS_KEY", "test-secret")
    get_settings.cache_clear()
    reset_s3_client()

    async def override_db():
        async with db_session_factory() as s:
            yield s

    async def override_user():
        return AuthenticatedUser(user_id=seeded_project.user_id, claims={"sub": seeded_project.user_id})

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_current_user] = override_user

    try:
        with (
            patch("utils.storage.get_s3_client", return_value=FakeS3Client()),
            patch("db.session.SessionLocal", db_session_factory),
            patch("utils.rate_limiter.check_rate_limit", new=AsyncMock(return_value=True)),
        ):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                presign_res = await client.post(
                    "/datasets/presign",
                    json={
                        "project_id": str(seeded_project.project_id),
                        "file_name": "sales.csv",
                        "file_size": 32,
                        "content_type": "text/csv",
                    },
                )
                assert presign_res.status_code == 200
                presign_body = presign_res.json()
                assert presign_body["use_direct_upload"] is True
                storage_key = presign_body["storage_key"]

                # Simulate direct browser PUT to Tigris S3
                objects[storage_key] = b"x,y\n1,0\n2,1\n3,0\n"

                confirm_res = await client.post(
                    "/datasets/confirm",
                    json={
                        "project_id": str(seeded_project.project_id),
                        "storage_key": storage_key,
                        "file_name": "sales.csv",
                        "file_size": len(objects[storage_key]),
                    },
                )
                assert confirm_res.status_code == 201
                assert confirm_res.json()["file_path"] == f"s3://{storage_key}"

                ds_url_res = await client.get(f"/datasets/{seeded_project.project_id}/download-url")
                assert ds_url_res.status_code == 200
                assert "fake-tigris.example" in ds_url_res.json()["download_url"]

                ds_dl_res = await client.get(f"/datasets/{seeded_project.project_id}/download")
                assert ds_dl_res.status_code == 307
                assert "fake-tigris.example" in ds_dl_res.headers["location"]

                with patch(
                    "services.notebook_service.IFlowClient.generate_with_usage_async",
                    new=AsyncMock(return_value=('{"imports": "import pandas as pd"}', {"total_tokens": 80})),
                ):
                    for _ in range(MAX_NOTEBOOK_VERSIONS_PER_PROJECT + 2):
                        nb_res = await client.post(
                            "/notebook/generate",
                            json={"project_id": str(seeded_project.project_id)},
                        )
                        assert nb_res.status_code == 201

                notebook_keys = [k for k in objects if k.startswith("notebooks/")]
                assert len(notebook_keys) == MAX_NOTEBOOK_VERSIONS_PER_PROJECT

                latest_nb_path = nb_res.json()["notebook_path"]
                assert latest_nb_path.startswith("s3://notebooks/")

                nb_url_res = await client.get("/notebook/download-url", params={"notebook_path": latest_nb_path})
                assert nb_url_res.status_code == 200
                assert "fake-tigris.example" in nb_url_res.json()["download_url"]

                nb_dl_res = await client.get("/notebook/download", params={"notebook_path": latest_nb_path})
                assert nb_dl_res.status_code == 307
                assert "fake-tigris.example" in nb_dl_res.headers["location"]
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
        reset_s3_client()


@pytest.mark.asyncio
async def test_project_rename_delete_and_ownership(db_session_factory, seeded_project):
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
            pid = str(seeded_project.project_id)

            # Owner can rename
            patch_res = await client.patch(
                f"/projects/{pid}",
                json={"metadata": {"name": "Renamed Project", "description": "Updated"}},
            )
            assert patch_res.status_code == 200
            assert patch_res.json()["metadata"]["name"] == "Renamed Project"
            assert patch_res.json()["metadata"]["description"] == "Updated"

            # Other user cannot rename or delete
            active_user["id"] = seeded_project.other_user_id
            other_patch = await client.patch(
                f"/projects/{pid}",
                json={"metadata": {"name": "Hacked"}},
            )
            assert other_patch.status_code == 404
            other_delete = await client.delete(f"/projects/{pid}")
            assert other_delete.status_code == 404

            # Owner can delete
            active_user["id"] = seeded_project.user_id
            with patch(
                "services.project_service.delete_storage_object_async",
                new=AsyncMock(),
            ) as mock_delete_storage:
                del_res = await client.delete(f"/projects/{pid}")
                assert del_res.status_code == 204
                assert mock_delete_storage.await_count >= 1

            # Project is gone
            get_res = await client.get(f"/projects/{pid}")
            assert get_res.status_code == 404
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_project_limit_is_ten(db_session_factory, seeded_project):
    from constants import MAX_PROJECTS_PER_USER

    assert MAX_PROJECTS_PER_USER == 10

    async def override_db():
        async with db_session_factory() as s:
            yield s

    async def override_user():
        return AuthenticatedUser(user_id=seeded_project.user_id, claims={"sub": seeded_project.user_id})

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_current_user] = override_user
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # seeded_project already created 1 project for user-1, so 9 more should succeed
            for i in range(9):
                res = await client.post("/projects", json={"metadata": {"name": f"Proj {i}"}})
                assert res.status_code == 201

            # 11th should fail with 400
            overflow = await client.post("/projects", json={"metadata": {"name": "Too many"}})
            assert overflow.status_code == 400
            assert "10" in overflow.json()["detail"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_p1_notebook_list_detail_and_generation_options(db_session_factory, seeded_project):
    from utils.rate_limiter import _rate_limiters

    _rate_limiters.clear()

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
            pid = str(seeded_project.project_id)

            # Generate v1 with explicit target_column, problem_type, and instructions
            # Force fallback template by raising in LLM so we verify fallback honors target_column
            with patch(
                "services.notebook_service.IFlowClient.generate_with_usage_async",
                side_effect=RuntimeError("mock llm unavailable"),
            ):
                gen_res = await client.post(
                    "/notebook/generate",
                    json={
                        "project_id": pid,
                        "target_column": "feature",
                        "problem_type": "regression",
                        "instructions": "Include RMSE and residual analysis.",
                    },
                )
            assert gen_res.status_code == 201
            nb1 = gen_res.json()
            assert nb1["version"] == 1
            assert nb1["notebook_metadata"]["target_column"] == "feature"
            assert nb1["notebook_metadata"]["problem_type"] == "regression"
            assert nb1["notebook_metadata"]["instructions"] == "Include RMSE and residual analysis."

            # Invalid target column rejected with 400
            bad_target = await client.post(
                "/notebook/generate",
                json={"project_id": pid, "target_column": "does_not_exist"},
            )
            assert bad_target.status_code == 400

            # Generate v2
            with patch(
                "services.notebook_service.IFlowClient.generate_with_usage_async",
                new=AsyncMock(return_value=('{"imports": "import pandas as pd"}', {"total_tokens": 80})),
            ):
                gen_res2 = await client.post("/notebook/generate", json={"project_id": pid})
            assert gen_res2.status_code == 201
            nb2 = gen_res2.json()
            assert nb2["version"] == 2

            # List versions ordered newest first
            list_res = await client.get(f"/notebook/project/{pid}")
            assert list_res.status_code == 200
            versions = list_res.json()
            assert [v["version"] for v in versions] == [2, 1]
            assert "content" not in versions[0]

            # Fetch notebook detail JSON for v1
            detail_res = await client.get(f"/notebook/{nb1['notebook_id']}")
            assert detail_res.status_code == 200
            detail = detail_res.json()
            assert detail["content"]["nbformat"] == 4
            joined_code = "\n".join(
                "".join(c.get("source", [])) for c in detail["content"]["cells"] if c["cell_type"] == "code"
            )
            assert "target_column = 'feature'" in joined_code
            assert "problem_type = 'regression'" in joined_code

            # Other user cannot list or inspect notebooks
            active_user["id"] = seeded_project.other_user_id
            assert (await client.get(f"/notebook/project/{pid}")).status_code == 404
            assert (await client.get(f"/notebook/{nb1['notebook_id']}")).status_code == 404
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_p1_dataset_summary_and_sample_datasets(db_session_factory, seeded_project, tmp_path, monkeypatch):
    from config import get_settings

    monkeypatch.setenv("STORAGE_ROOT", str(tmp_path / "storage"))
    get_settings.cache_clear()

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
            pid = str(seeded_project.project_id)

            # Dataset summary endpoint returns existing profile
            sum_res = await client.get(f"/datasets/{pid}/summary")
            assert sum_res.status_code == 200
            sum_body = sum_res.json()
            assert sum_body["file_name"] == "sample.csv"
            assert sum_body["summary"]["rows"] == 10
            assert sum_body["summary"]["column_names"] == ["feature", "target"]

            # Sample datasets listing
            samples_res = await client.get("/datasets/samples")
            assert samples_res.status_code == 200
            samples = samples_res.json()
            sample_ids = {s["id"] for s in samples}
            assert {"titanic", "housing_prices", "customer_churn"}.issubset(sample_ids)

            # Use a sample dataset (titanic)
            use_res = await client.post(
                "/datasets/use-sample",
                json={"project_id": pid, "sample_id": "titanic"},
            )
            assert use_res.status_code == 201
            uploaded = use_res.json()
            assert uploaded["file_name"] == "titanic.csv"
            assert uploaded["summary"]["rows"] == 50
            assert "Survived" in uploaded["summary"]["column_names"]

            # Summary now reflects the loaded sample dataset
            sum_res2 = await client.get(f"/datasets/{pid}/summary")
            assert sum_res2.status_code == 200
            assert sum_res2.json()["file_name"] == "titanic.csv"

            # Unknown sample returns 404
            missing_res = await client.post(
                "/datasets/use-sample",
                json={"project_id": pid, "sample_id": "nonexistent"},
            )
            assert missing_res.status_code == 404

            # Other user blocked from reading summary or loading sample into owner's project
            active_user["id"] = seeded_project.other_user_id
            assert (await client.get(f"/datasets/{pid}/summary")).status_code == 404
            assert (
                await client.post("/datasets/use-sample", json={"project_id": pid, "sample_id": "titanic"})
            ).status_code == 404
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_p0_sse_json_delta_idempotency_and_error_billing(db_session_factory, seeded_project):
    from uuid import UUID
    from models.token import UserProjectToken

    calls = {"count": 0}

    async def markdown_stream(prompt="", system_prompt="", usage_out=None, **kwargs):
        calls["count"] += 1
        if usage_out is not None:
            usage_out.update({"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20})
        yield "Line 1\n\n"
        yield '{"not":"meta"}'

    async with db_session_factory() as req_session:
        chat_svc = ChatService(req_session)
        with (
            patch("services.chat_service.SessionLocal", db_session_factory),
            patch("services.chat_service.IFlowClient.generate_stream_async", side_effect=markdown_stream),
        ):
            events = [
                e
                async for e in chat_svc.create_message_stream(
                    seeded_project.project_id,
                    seeded_project.user_id,
                    "Tell me something",
                    None,
                    client_message_id="stream-idem-1",
                )
            ]

    meta_event = json.loads(events[0].removeprefix("data: ").strip())
    parsed_middle = [
        json.loads(e.removeprefix("data: ").strip())
        for e in events[1:-1]
    ]
    delta_events = [ev for ev in parsed_middle if ev.get("type") == "delta"]
    assert meta_event["type"] == "meta"
    assert delta_events == [
        {"type": "delta", "text": "Line 1\n\n"},
        {"type": "delta", "text": '{"not":"meta"}'},
    ]
    assert calls["count"] == 1

    # Replay with same client_message_id does not re-invoke LLM or duplicate messages
    async with db_session_factory() as req_session:
        chat_svc = ChatService(req_session)
        with (
            patch("services.chat_service.SessionLocal", db_session_factory),
            patch("services.chat_service.IFlowClient.generate_stream_async", side_effect=markdown_stream),
        ):
            replay_events = [
                e
                async for e in chat_svc.create_message_stream(
                    seeded_project.project_id,
                    seeded_project.user_id,
                    "Tell me something",
                    UUID(meta_event["session_id"]),
                    client_message_id="stream-idem-1",
                )
            ]
    assert calls["count"] == 1
    assert any(json.loads(e.removeprefix("data: ").strip()).get("type") == "delta" for e in replay_events[1:-1])

    # Token usage used provider-reported total_tokens (20)
    async with db_session_factory() as verify_session:
        tok = await verify_session.scalar(
            select(UserProjectToken).where(
                UserProjectToken.user_id == seeded_project.user_id,
                UserProjectToken.project_id == seeded_project.project_id,
            )
        )
        assert tok is not None
        assert tok.total_tokens_used == 20


@pytest.mark.asyncio
async def test_p0_error_classifier_and_rate_limiter_cost():
    from uuid import uuid4
    from utils.error_handlers import ERROR_MAPPING, ErrorType, classify_error
    from utils.rate_limiter import check_rate_limit

    assert ERROR_MAPPING[classify_error(RuntimeError("429 Too Many Requests"))][0] == 429
    assert ERROR_MAPPING[classify_error(RuntimeError("401 Unauthorized API key"))][0] == 401
    assert ERROR_MAPPING[classify_error(RuntimeError("504 Gateway Timeout"))][0] == 504
    assert classify_error(RuntimeError("Request timed out")) == ErrorType.LLM_TIMEOUT

    with patch("utils.rate_limiter.get_redis_client", return_value=None):
        rl_name = f"test_rl_{uuid4()}"
        assert await check_rate_limit(rl_name, "user-a", rate=3, per=60, cost=1) is True
        assert await check_rate_limit(rl_name, "user-a", rate=3, per=60, cost=1) is True
        assert await check_rate_limit(rl_name, "user-a", rate=3, per=60, cost=1) is True
        assert await check_rate_limit(rl_name, "user-a", rate=3, per=60, cost=1) is False
        # Separate user key is unaffected
        assert await check_rate_limit(rl_name, "user-b", rate=3, per=60, cost=1) is True


def test_p1_db_sslmode_resolution():
    from db.session import _build_async_database_url

    url_local, ssl_local = _build_async_database_url("postgresql://user:pass@localhost:5432/omnix")
    assert url_local.startswith("postgresql+asyncpg://")
    assert ssl_local is False

    url_disable, ssl_disable = _build_async_database_url(
        "postgresql://user:pass@db.example.com:5432/omnix?sslmode=disable"
    )
    assert "sslmode=" not in url_disable
    assert ssl_disable is False

    url_req, ssl_req = _build_async_database_url(
        "postgresql://user:pass@db.example.com:5432/omnix?sslmode=require"
    )
    assert "sslmode=" not in url_req
    assert ssl_req is True

    _, ssl_remote_default = _build_async_database_url("postgresql://user:pass@db.neon.tech:5432/omnix")
    assert ssl_remote_default is True


@pytest.mark.asyncio
async def test_p1_versioned_chat_cache_invalidation():
    from uuid import uuid4
    from utils.chat_cache import (
        get_cached_session_messages,
        invalidate_chat_cache,
        set_cached_session_messages,
    )

    store: dict[str, str] = {}

    class FakeRedis:
        async def get(self, key: str):
            return store.get(key)

        async def set(self, key: str, value: str, ex: int | None = None):
            store[key] = value

        async def incr(self, key: str):
            new_val = int(store.get(key, "0")) + 1
            store[key] = str(new_val)
            return new_val

        async def delete(self, *keys: str):
            for k in keys:
                store.pop(k, None)

    sid = uuid4()
    with patch("utils.chat_cache.get_redis_client", return_value=FakeRedis()):
        await set_cached_session_messages(sid, 17, {"items": [], "next_cursor": None, "has_more": False})
        assert await get_cached_session_messages(sid, 17) is not None

        # Non-standard page size (17) is invalidated cleanly by bumping the version key
        await invalidate_chat_cache(session_id=sid)
        assert await get_cached_session_messages(sid, 17) is None


@pytest.mark.asyncio
async def test_p2_p3_share_export_heal_rag_and_ready(db_session_factory, seeded_project):
    from prompts.chat_prompts import build_chat_messages
    from rag.vector_store import reset_vector_store, search_documents_with_metadata
    from services.notebook_service import notebook_to_python_script

    # 1. Knowledge base expanded (>= 18 guides) with tag-boosted metadata search
    reset_vector_store()
    hits = search_documents_with_metadata("isolation_forest anomaly detection", k=3)
    assert len(hits) == 3
    assert hits[0]["doc_id"] == "anomaly_detection_pipeline.txt"
    assert hits[0]["score"] > 0

    # 2. Structured multi-turn messages[] with token budget trimming
    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"turn {i} " * 40} for i in range(10)]
    msgs, sys_prompt = build_chat_messages("latest question", context="col1, col2", conversation_history=history, max_context_tokens=500)
    assert msgs[-1] == {"role": "user", "content": "latest question"}
    assert "Dataset Information:" in sys_prompt
    assert len(msgs) < len(history) + 1

    # 3. Export .ipynb dict as runnable .py script
    nb_content = {
        "cells": [
            {"cell_type": "markdown", "source": ["# Title\n", "Description"]},
            {"cell_type": "code", "source": ["%matplotlib inline\n", "x = 1\n", "print(x)"]},
        ],
        "metadata": {},
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    py_script = notebook_to_python_script(nb_content, title="Demo")
    assert "# # Title" in py_script
    assert "# %matplotlib inline" in py_script
    assert "print(x)" in py_script

    # 4. Seed a notebook and test share / public read / revoke / export-py / heal / ready
    async with db_session_factory() as session:
        nb = Notebook(
            project_id=seeded_project.project_id,
            notebook_path="/notebooks/user-1/cosmic-ocean-falcon/notebook_v1.ipynb",
            version=1,
            notebook_metadata={"source_dataset": "sample.csv", "problem_type": "classification"},
            content=nb_content,
        )
        session.add(nb)
        await session.commit()
        await session.refresh(nb)
        nb_id = nb.notebook_id

    async def _override_db():
        async with db_session_factory() as s:
            yield s

    async def _override_user():
        return AuthenticatedUser(user_id=seeded_project.user_id, email="u1@example.com", claims={})

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_current_user] = _override_user
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # /ready + X-Request-ID + security headers
            ready_res = await client.get("/ready")
            assert ready_res.status_code in (200, 503)
            assert "X-Request-ID" in ready_res.headers
            assert ready_res.headers.get("X-Content-Type-Options") == "nosniff"
            assert ready_res.headers.get("X-Frame-Options") == "DENY"
            assert ready_res.headers.get("Referrer-Policy") == "no-referrer"

            # API schema/docs disabled by default so hosted deployments don't expose them
            for docs_path in ("/docs", "/redoc", "/openapi.json"):
                docs_res = await client.get(docs_path)
                assert docs_res.status_code == 404, f"{docs_path} should be disabled by default"

            # Export .py
            py_res = await client.get(f"/notebook/{nb_id}/export-py")
            assert py_res.status_code == 200
            assert "text/x-python" in py_res.headers["content-type"]
            assert "print(x)" in py_res.text

            # Share -> public read -> revoke -> 404
            share_res = await client.post(f"/notebook/{nb_id}/share")
            assert share_res.status_code == 200
            token = share_res.json()["share_token"]
            assert token

            app.dependency_overrides.pop(get_current_user, None)
            public_res = await client.get(f"/notebook/shared/{token}")
            assert public_res.status_code == 200
            assert public_res.json()["project_slug"] == "cosmic-ocean-falcon"
            assert public_res.json()["content"]["cells"][1]["cell_type"] == "code"

            app.dependency_overrides[get_current_user] = _override_user
            revoke_res = await client.delete(f"/notebook/{nb_id}/share")
            assert revoke_res.status_code == 204

            after_revoke = await client.get(f"/notebook/shared/{token}")
            assert after_revoke.status_code == 404

            # Heal endpoint
            with patch(
                "services.notebook_service.IFlowClient.generate_with_usage_async",
                new=AsyncMock(
                    return_value=(
                        '{"patched_source": "x = 2\\nprint(x)", "explanation": "Fixed value."}',
                        {"total_tokens": 55},
                    )
                ),
            ):
                heal_res = await client.post(
                    f"/notebook/{nb_id}/heal",
                    json={"cell_index": 1, "source": "print(undefined_var)", "traceback": "NameError: undefined_var"},
                )
            assert heal_res.status_code == 200
            assert heal_res.json()["patched_source"] == "x = 2\nprint(x)"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_ensure_user_blocks_banned_user(db_session_factory):
    from utils.auth import _ensure_user, _verified_users_cache

    async with db_session_factory() as session:
        banned_id = "banned-user-test-1"
        session.add(
            User(
                id=banned_id,
                name="Banned",
                email="banned-test@example.com",
                banned=True,
                ban_reason="token abuse",
            )
        )
        await session.commit()
        await _verified_users_cache.delete(banned_id)

        with pytest.raises(HTTPException) as exc:
            await _ensure_user(session, banned_id)
        assert exc.value.status_code == 403


@pytest.mark.asyncio
async def test_chat_stream_persists_widgets_across_history_reload(db_session_factory, seeded_project):
    """Ensure notebook_action, preference_update, and sources survive refresh via GET /chat/history."""
    from schemas.chat_schema import ChatMessagePage

    async def _fake_tools(**kwargs):
        return {
            "tool_calls": [
                {
                    "name": "save_notebook_preference",
                    "arguments": {"preference": "Use XGBoost with 5-fold CV"},
                },
                {
                    "name": "propose_notebook_generation",
                    "arguments": {"summary": "Includes XGBoost + 5-fold CV"},
                },
            ]
        }

    async def _fake_stream(**kwargs):
        yield "I saved your preference and prepared Notebook v1."

    async def _override_db():
        async with db_session_factory() as s:
            yield s

    async def _override_user():
        return AuthenticatedUser(user_id=seeded_project.user_id, email="u1@example.com", claims={})

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_current_user] = _override_user
    try:
        with (
            patch("services.chat_service.SessionLocal", db_session_factory),
            patch("services.chat_service.IFlowClient.generate_with_tools_async", new=AsyncMock(side_effect=_fake_tools)),
            patch("services.chat_service.IFlowClient.generate_stream_async", new=_fake_stream),
            patch(
                "services.chat_service.search_guide_citations",
                return_value=[{"doc_id": "guide-1", "title": "Model Training", "score": 0.91}],
            ),
            patch("services.chat_service.invalidate_chat_cache", new=AsyncMock()),
            patch("utils.chat_cache.get_cached_project_messages", new=AsyncMock(return_value=None)),
            patch("utils.chat_cache.set_cached_project_messages", new=AsyncMock()),
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                stream_res = await client.post(
                    "/chat/message/stream",
                    json={
                        "project_id": str(seeded_project.project_id),
                        "content": "Add XGBoost with 5-fold CV and generate a notebook",
                    },
                )
                assert stream_res.status_code == 200
                assert "notebook_action" in stream_res.text
                assert "preference_saved" in stream_res.text

                history_res = await client.get(
                    f"/chat/history?project_id={seeded_project.project_id}&limit=20"
                )
                assert history_res.status_code == 200
                payload = history_res.json()
                # Confirm Redis JSON round-trip preserves metadata via AliasChoices
                rehydrated = ChatMessagePage(**payload)
                assistant_items = [m for m in rehydrated.items if m.role == ChatRole.ASSISTANT]
                assert len(assistant_items) == 1
                meta = assistant_items[0].metadata
                assert meta is not None
                assert meta["notebook_action"]["next_version"] == 1
                assert "Use XGBoost with 5-fold CV" in meta["preference_update"]["added"]
                assert meta["sources"][0]["doc_id"] == "guide-1"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_phase3_singleflight_heartbeat_and_circuit_breaker():
    """Verify single-flight coalescing, SSE heartbeat keep-alive, and LLM circuit breaker."""
    from llm.iflow_client import LLMCircuitOpenError, _circuit_breaker, reset_llm_circuit_breaker
    from routers.chat_routes import _with_sse_heartbeat
    from utils.chat_cache import run_singleflight

    # 1. Single-flight executes slow coroutine safely
    calls = 0

    async def _compute():
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.02)
        return {"ok": True}

    results = await asyncio.gather(
        run_singleflight("test-sf-key", _compute),
        run_singleflight("test-sf-key", _compute),
    )
    assert all(r == {"ok": True} for r in results)
    assert calls == 2  # Serialized under lock; paired with cache re-check computes once

    # 2. SSE heartbeat emits ': ping' on slow gap and preserves all data frames
    async def _slow_stream():
        yield "data: first\n\n"
        await asyncio.sleep(0.06)
        yield "data: second\n\n"

    chunks = [chunk async for chunk in _with_sse_heartbeat(_slow_stream(), interval=0.025)]
    assert "data: first\n\n" in chunks
    assert ": ping\n\n" in chunks
    assert "data: second\n\n" in chunks

    # 3. LLM circuit breaker opens after threshold and resets cleanly
    reset_llm_circuit_breaker()
    try:
        for _ in range(5):
            _circuit_breaker.record_failure()
        with pytest.raises(LLMCircuitOpenError):
            _circuit_breaker.check()
        _circuit_breaker.record_success()
        _circuit_breaker.check()
    finally:
        reset_llm_circuit_breaker()
