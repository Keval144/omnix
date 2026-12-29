"""Comprehensive tests for Omnix complex data & multimodal pipeline (Phases 0-5)."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import zipfile

import numpy as np
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from constants import (
    MAX_COMPLEX_UPLOAD_SIZE_BYTES,
    MAX_UPLOAD_SIZE_BYTES,
    PRESIGNED_URL_EXPIRY_SECONDS,
    get_max_upload_bytes_for_extension,
    resolve_modality_for_extension,
)
from prompts.notebook_prompts import build_notebook_prompt, get_notebook_sections, get_template_key
from services.chat_tools import execute_query_assets_tool
from services.execution_service import get_execution_status
from services.profilers import profile_complex_dataset
from services.profilers.array_profiler import profile_array_file
from services.profilers.audio_profiler import profile_audio_file, profile_audio_zip
from services.profilers.image_profiler import profile_image_file, profile_image_zip
from services.profilers.video_profiler import profile_video_file, profile_video_zip
from utils.zip_guard import (
    ZipValidationError,
    infer_label_from_archive_path,
    inspect_zip_archive,
    is_safe_zip_member_path,
    sniff_magic_modality,
)


def _make_minimal_png(width: int = 32, height: int = 24, color_type: int = 2) -> bytes:
    """Create a minimal valid PNG header bytes payload for parser testing."""
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_data)) + b"IHDR" + ihdr_data + b"\x00\x00\x00\x00"
    iend = struct.pack(">I", 0) + b"IEND" + b"\x00\x00\x00\x00"
    return sig + ihdr + iend


def test_constants_and_modality_resolution():
    assert MAX_UPLOAD_SIZE_BYTES == 50 * 1024 * 1024
    assert MAX_COMPLEX_UPLOAD_SIZE_BYTES == 400 * 1024 * 1024
    assert PRESIGNED_URL_EXPIRY_SECONDS >= 1800

    assert resolve_modality_for_extension(".csv") == "tabular"
    assert resolve_modality_for_extension(".parquet") == "array"
    assert resolve_modality_for_extension(".npz") == "array"
    assert resolve_modality_for_extension(".png") == "image"
    assert resolve_modality_for_extension(".wav") == "audio"
    assert resolve_modality_for_extension(".mp4") == "video"
    assert resolve_modality_for_extension(".zip") == "archive"

    assert get_max_upload_bytes_for_extension(".csv") == 50 * 1024 * 1024
    assert get_max_upload_bytes_for_extension(".zip") == 400 * 1024 * 1024
    assert get_max_upload_bytes_for_extension(".mp4") == 400 * 1024 * 1024


def test_zip_guard_safety_and_labels(tmp_path: Path):
    assert is_safe_zip_member_path("train/cats/001.png") is True
    assert is_safe_zip_member_path("../evil.sh") is False
    assert is_safe_zip_member_path("/etc/passwd") is False
    assert is_safe_zip_member_path("C:/windows/system32/cmd.exe") is False
    assert infer_label_from_archive_path("train/cats/001.png") == "cats"
    assert infer_label_from_archive_path("images/001.png") is None

    assert sniff_magic_modality(_make_minimal_png()) == "image"
    assert sniff_magic_modality(b"fLaC\x00\x00") == "audio"
    assert sniff_magic_modality(b"\x93NUMPY\x01\x00") == "array"

    # Reject zip-slip
    bad_zip = tmp_path / "slip.zip"
    with zipfile.ZipFile(bad_zip, "w") as zf:
        zf.writestr("../escape.txt", b"boom")
    with pytest.raises(ZipValidationError, match="Unsafe path"):
        inspect_zip_archive(bad_zip)

    # Reject nested zip
    nested_zip = tmp_path / "nested.zip"
    with zipfile.ZipFile(nested_zip, "w") as zf:
        zf.writestr("inner.zip", b"PK\x03\x04fake")
    with pytest.raises(ZipValidationError, match="Nested archives"):
        inspect_zip_archive(nested_zip)

    # Reject exceeding max files
    many_zip = tmp_path / "many.zip"
    with zipfile.ZipFile(many_zip, "w") as zf:
        for i in range(5):
            zf.writestr(f"img_{i}.png", _make_minimal_png())
    with pytest.raises(ZipValidationError, match="file count"):
        inspect_zip_archive(many_zip, max_files=3)

    # Reject compression bomb ratio
    bomb_zip = tmp_path / "bomb.zip"
    with zipfile.ZipFile(bomb_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("zeros.bin", b"\x00" * (2 * 1024 * 1024))
    with pytest.raises(ZipValidationError, match="compression ratio"):
        inspect_zip_archive(bomb_zip)


def test_array_profiler_npy_npz_jsonl_and_advisor(tmp_path: Path):
    # .npy tensor with NaN
    arr = np.random.randn(100, 128).astype(np.float32)
    arr[0, 0] = np.nan
    npy_path = tmp_path / "features.npy"
    np.save(npy_path, arr)
    summary, assets = profile_array_file(npy_path)
    assert summary["modality"] == "array"
    assert summary["advisor"]["recommendation"] == "neural_network"
    assert assets[0]["flags"] == ["has_nan"]
    assert summary["estimated_vram_mb"] > 0

    # .npz small tabular-ish array
    npz_path = tmp_path / "small.npz"
    np.savez(npz_path, X=np.zeros((200, 8), dtype=np.float32), y=np.zeros(200, dtype=np.int64))
    summary2, assets2 = profile_array_file(npz_path)
    assert len(assets2) == 2
    assert summary2["advisor"]["recommendation"] == "gbdt_first"

    # .jsonl
    jsonl_path = tmp_path / "records.jsonl"
    jsonl_path.write_text(
        "\n".join(json.dumps({"id": i, "text": f"row {i}", "label": i % 2}) for i in range(15)),
        encoding="utf-8",
    )
    summary3, assets3 = profile_array_file(jsonl_path)
    assert summary3["rows"] == 15
    assert summary3["columns"] == 3
    assert len(assets3) == 3

    # .parquet via pandas/duckdb if engine available
    try:
        pq_path = tmp_path / "tab.parquet"
        pd.DataFrame({"a": [1, 2, None], "b": ["x", "y", "z"]}).to_parquet(pq_path)
    except Exception:
        pq_path = None
    if pq_path and pq_path.exists():
        pq_summary, _ = profile_array_file(pq_path)
        assert pq_summary["rows"] == 3
        assert pq_summary["missing_values"]["a"] == 1


def test_image_profiler_single_and_zip(tmp_path: Path):
    png_a = _make_minimal_png(64, 48, color_type=2)
    png_b = _make_minimal_png(32, 32, color_type=6)
    img_path = tmp_path / "sample.png"
    img_path.write_bytes(png_a)

    s_single, a_single = profile_image_file(img_path)
    assert s_single["modality"] == "image"
    assert a_single[0]["width"] == 64
    assert a_single[0]["height"] == 48
    assert a_single[0]["channels"] == 3

    zip_path = tmp_path / "vision_bundle.zip"
    with zipfile.ZipFile(zip_path, "w") as zf:
        zf.writestr("train/cats/c1.png", png_a)
        zf.writestr("train/cats/c1_dup.png", png_a)  # exact duplicate
        zf.writestr("train/dogs/d1.png", png_b)
        zf.writestr("train/dogs/broken.png", b"not a real png")

    dom, summary, assets = profile_complex_dataset(zip_path, "vision_bundle.zip")
    assert dom == "image"
    assert summary["asset_count"] == 4
    assert summary["duplicate_count"] == 1
    assert summary["corrupt_count"] == 1
    assert summary["class_distribution"]["cats"] == 2
    assert summary["class_distribution"]["dogs"] == 2
    assert len(assets) == 4


def test_audio_and_video_profilers_with_ffmpeg(tmp_path: Path):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        pytest.skip("ffmpeg not installed in this environment")

    wav_path = tmp_path / "tone.wav"
    subprocess.run(
        [
            ffmpeg, "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.5",
            "-ar", "16000", "-ac", "1", str(wav_path),
        ],
        check=True,
        capture_output=True,
    )
    a_sum, a_assets = profile_audio_file(wav_path)
    assert a_sum["modality"] == "audio"
    assert a_assets[0]["sample_rate"] == 16000
    assert a_assets[0]["channels"] == 1
    assert a_assets[0]["duration_s"] >= 0.4

    a_zip = tmp_path / "audio_ds.zip"
    with zipfile.ZipFile(a_zip, "w") as zf:
        zf.write(wav_path, arcname="train/beep/b1.wav")
    az_sum, az_assets = profile_audio_zip(a_zip)
    assert az_sum["class_distribution"]["beep"] == 1
    assert len(az_assets) == 1

    mp4_path = tmp_path / "clip.mp4"
    subprocess.run(
        [
            ffmpeg, "-y", "-f", "lavfi", "-i", "testsrc=duration=0.6:size=160x120:rate=15",
            "-pix_fmt", "yuv420p", str(mp4_path),
        ],
        check=True,
        capture_output=True,
    )
    v_sum, v_assets = profile_video_file(mp4_path)
    assert v_sum["modality"] == "video"
    assert v_assets[0]["width"] == 160
    assert v_assets[0]["height"] == 120
    assert v_assets[0]["fps"] is not None
    assert "no_audio" in v_assets[0]["flags"]

    v_zip = tmp_path / "video_ds.zip"
    with zipfile.ZipFile(v_zip, "w") as zf:
        zf.write(mp4_path, arcname="train/demo/v1.mp4")
    vz_sum, vz_assets = profile_video_zip(v_zip)
    assert vz_sum["class_distribution"]["demo"] == 1
    assert len(vz_assets) == 1


def test_prompts_rag_chat_tool_and_gpu_status():
    assert get_template_key("audio", "audio") == "audio"
    assert get_template_key("video", "video") == "video"
    assert len(get_notebook_sections("audio", "audio")) >= 8
    assert len(get_notebook_sections("video", "video")) >= 8

    audio_prompt = build_notebook_prompt("SpecAugment guide", {"problem_type": "audio", "domain": "audio", "modality": "audio"}, "sounds.zip")
    video_prompt = build_notebook_prompt("VideoMAE guide", {"problem_type": "video", "domain": "video", "modality": "video"}, "clips.zip")
    assert "Whisper" in audio_prompt
    assert "VideoMAE" in video_prompt

    assert (BACKEND_DIR / "knowledge" / "audio_pipeline.txt").exists()
    assert (BACKEND_DIR / "knowledge" / "video_pipeline.txt").exists()

    assets = [
        {"name": "a.png", "label": "cat", "size_bytes": 1000, "flags": []},
        {"name": "b.png", "label": "cat", "size_bytes": 2000, "flags": ["duplicate"]},
        {"name": "c.png", "label": "dog", "size_bytes": 3000, "flags": ["corrupt"]},
    ]
    assert execute_query_assets_tool(assets, operation="count", label="cat")["matched_assets"] == 2
    assert execute_query_assets_tool(assets, operation="flags")["flags"] == {"duplicate": 1, "corrupt": 1}
    assert execute_query_assets_tool(assets, operation="label_counts")["labels"] == {"cat": 2, "dog": 1}
    assert len(execute_query_assets_tool(assets, operation="sample", limit=2)["sample"]) == 2

    status = get_execution_status()
    assert "gpu_worker_configured" in status


def test_pytorch_preferred_over_tensorflow_in_guides_and_prompts():
    knowledge_dir = BACKEND_DIR / "knowledge"
    for fname in (
        "deep_learning_pipeline.txt",
        "computer_vision_pipeline.txt",
        "audio_pipeline.txt",
        "video_pipeline.txt",
        "time_series_pipeline.txt",
    ):
        text = (knowledge_dir / fname).read_text(encoding="utf-8").lower()
        assert "import tensorflow" not in text, f"{fname} should not import tensorflow"
        assert "from tensorflow" not in text, f"{fname} should not import from tensorflow"
        assert "imagedatagenerator" not in text, f"{fname} should not recommend ImageDataGenerator"
        assert "torch" in text, f"{fname} should cover PyTorch"

    cv_prompt = build_notebook_prompt("guide", {"problem_type": "computer_vision", "domain": "computer_vision"}, "imgs.zip")
    dl_prompt = build_notebook_prompt("guide", {"problem_type": "deep_learning", "domain": "deep_learning"}, "arr.npz")
    assert "PyTorch" in cv_prompt and "ImageDataGenerator" not in cv_prompt and "tf.data" not in cv_prompt
    assert "PyTorch" in dl_prompt and "torch.save" in dl_prompt


def test_cv_audio_video_dl_fallbacks_are_valid_pytorch_and_no_syntax_errors():
    import ast
    from services.notebook_fallbacks import (
        audit_notebook_quality,
        build_audio_fallback_sections,
        build_cv_fallback_sections,
        build_dl_fallback_sections,
        build_tabular_classification_fallback_sections,
        build_tabular_regression_fallback_sections,
        build_video_fallback_sections,
        validate_and_repair_sections,
    )
    from services.notebook_service import NotebookService

    cv_info = {
        "modality": "image",
        "domain": "computer_vision",
        "problem_type": "computer_vision",
        "is_archive": True,
        "recommended_input_size": 224,
        "class_distribution": {"ants": 124, "bees": 121},
    }
    cases = [
        ("hymenoptera_data.zip", cv_info, get_notebook_sections("computer_vision", "computer_vision"), build_cv_fallback_sections("hymenoptera_data.zip", cv_info)),
        ("sounds.zip", {"modality": "audio", "domain": "audio", "problem_type": "audio"}, get_notebook_sections("audio", "audio"), build_audio_fallback_sections("sounds.zip", {"modality": "audio"})),
        ("clips.zip", {"modality": "video", "domain": "video", "problem_type": "video"}, get_notebook_sections("video", "video"), build_video_fallback_sections("clips.zip", {"modality": "video"})),
        ("tensors.npz", {"modality": "array", "domain": "deep_learning", "problem_type": "deep_learning"}, get_notebook_sections("deep_learning", "deep_learning"), build_dl_fallback_sections("tensors.npz", {"modality": "array"})),
        ("heart.csv", {"modality": "tabular", "domain": "tabular", "problem_type": "classification", "column_names": ["age", "chol", "target"]}, get_notebook_sections("classification", "tabular"), build_tabular_classification_fallback_sections("heart.csv", {"column_names": ["age", "chol", "target"]}, "target")),
        ("housing.csv", {"modality": "tabular", "domain": "tabular", "problem_type": "regression", "column_names": ["area", "rooms", "price"]}, get_notebook_sections("regression", "tabular"), build_tabular_regression_fallback_sections("housing.csv", {"column_names": ["area", "rooms", "price"]}, "price")),
    ]
    for fname, info, template, expected_sections in cases:
        sections = NotebookService._build_fallback_sections(fname, info, target_column=(info.get("column_names") or [None])[-1])
        assert sections == expected_sections
        expected_keys = [s["key"] for s in template]
        audit = audit_notebook_quality(sections, expected_keys)
        assert audit["is_production_ready"], f"{fname} failed quality audit: {audit['issues']}"
        assert audit["score"] == 10.0, f"{fname} scored {audit['score']}: {audit['issues']}"
        for sec in template:
            code = sections.get(sec["key"], "")
            assert code.strip(), f"{fname} missing non-empty code for section '{sec['key']}'"
            assert "df = import zipfile" not in code
            ast.parse(code)

    # Verify quality gate catches broken syntax, empty cells, len(gen), pass stubs,
    # A.RandomErasing, model.features, unguarded CUDA, missing no_grad, and undefined symbols.
    expected_keys = [s["key"] for s in get_notebook_sections("computer_vision", "computer_vision")]
    broken_llm = {
        "imports": "import torch",
        "data_loading": "df = import zipfile\nwith zipfile.ZipFile('a.zip') as zf: pass",
        "augmentation": "",
    }
    repaired, report = validate_and_repair_sections(broken_llm, expected_keys, build_cv_fallback_sections("hymenoptera_data.zip", cv_info))
    assert report["generation_source"] == "verified_template"
    assert report["quality_score"] == 10.0
    assert "df = import zipfile" not in repaired["data_loading"]
    assert repaired["augmentation"].strip()

    stub_llm = {
        "imports": "import torch, timm",
        "data_loading": "def load_it():\n    return 1",
        "preprocessing": "def audit():\n    return []",
        "augmentation": "x = len(i for i in [1, 2])",
        "train_test_split": "def split():\n    return ()",
        "model_architecture": "def get_m():\n    m = timm.create_model('convnext_tiny')\n    for p in m.features.parameters(): pass",
        "training": "for epoch in range(2):\n    print('done')",
        "model_saving": "x = torch.randn(1).to('cuda')",
        "evaluation": "def ev():\n    pass",
        "visualization": "def plot_top_losses():\n    pass",
    }
    audit_stub = audit_notebook_quality(stub_llm, expected_keys)
    joined = " | ".join(audit_stub["issues"])
    assert "len() called on generator" in joined
    assert "invalid timm attribute .features" in joined
    assert "hardcoded .to('cuda')" in joined
    assert "disconnected" in joined

    repaired_stub, rep_stub = validate_and_repair_sections(stub_llm, expected_keys, build_cv_fallback_sections("hymenoptera_data.zip", cv_info))
    assert rep_stub["generation_source"] == "verified_template"
    assert rep_stub["quality_score"] == 10.0
    assert "train_loader" in repaired_stub["train_test_split"]
    assert "A.RandomErasing" not in repaired_stub["augmentation"]
    assert "model.features" not in repaired_stub["model_architecture"]
    assert "plot_top_losses" not in repaired_stub["visualization"]
    assert "plt.subplots" in repaired_stub["visualization"]


def test_generated_tabular_notebooks_execute_end_to_end(tmp_path: Path, monkeypatch):
    import sys
    import types
    from services.notebook_fallbacks import (
        build_tabular_classification_fallback_sections,
        build_tabular_regression_fallback_sections,
    )

    pytest.importorskip("sklearn")
    pytest.importorskip("joblib")

    # Provide lightweight stub for matplotlib.pyplot when backend venv omits plotting libs
    class _DummyAxis:
        def __getattr__(self, _name):
            return lambda *a, **kw: None

    class _DummyAxesGrid:
        def __getitem__(self, _idx):
            return _DummyAxis()

    class _DummyFig:
        def __getattr__(self, _name):
            return lambda *a, **kw: None

    if "matplotlib" not in sys.modules:
        fake_plt = types.ModuleType("matplotlib.pyplot")
        fake_plt.subplots = lambda *a, **kw: (_DummyFig(), _DummyAxesGrid())
        fake_plt.tight_layout = lambda *a, **kw: None
        fake_plt.show = lambda *a, **kw: None
        fake_mpl = types.ModuleType("matplotlib")
        fake_mpl.pyplot = fake_plt
        monkeypatch.setitem(sys.modules, "matplotlib", fake_mpl)
        monkeypatch.setitem(sys.modules, "matplotlib.pyplot", fake_plt)
        from sklearn.metrics import ConfusionMatrixDisplay, PrecisionRecallDisplay, RocCurveDisplay
        monkeypatch.setattr(ConfusionMatrixDisplay, "from_predictions", classmethod(lambda cls, *a, **kw: None))
        monkeypatch.setattr(RocCurveDisplay, "from_predictions", classmethod(lambda cls, *a, **kw: None))
        monkeypatch.setattr(PrecisionRecallDisplay, "from_predictions", classmethod(lambda cls, *a, **kw: None))
    else:
        import matplotlib
        matplotlib.use("Agg")

    monkeypatch.chdir(tmp_path)
    rng = np.random.default_rng(42)
    n = 120
    age = rng.integers(30, 75, size=n)
    chol = rng.normal(240, 40, size=n)
    cp = rng.integers(0, 4, size=n)
    y_cls = ((age > 54).astype(int) + (chol > 250).astype(int) + (cp >= 2).astype(int) >= 2).astype(int)
    df_cls = pd.DataFrame({"age": age, "chol": chol, "cp": cp, "target": y_cls})
    # Add duplicate rows like heart.csv to prove dedup runs BEFORE splitting!
    df_cls = pd.concat([df_cls, df_cls.iloc[:20]], ignore_index=True)
    csv_cls = tmp_path / "heart_smoke.csv"
    df_cls.to_csv(csv_cls, index=False)

    cls_sections = build_tabular_classification_fallback_sections("heart_smoke.csv", {"column_names": list(df_cls.columns)}, "target")
    cls_keys = [s["key"] for s in get_notebook_sections("classification", "tabular")]
    cls_code = "\n\n".join(cls_sections[k] for k in cls_keys)
    ns_cls: dict = {}
    exec(compile(cls_code, "heart_smoke.ipynb", "exec"), ns_cls)
    assert (tmp_path / "model_bundle.joblib").exists()
    assert len(ns_cls["df"]) == n  # duplicates removed!
    assert ns_cls["verdict"] in {"HEALTHY FIT", "OVERFITTING RISK", "UNDERFITTING RISK"}

    y_reg = np.exp(4.0 + 0.02 * age + 0.002 * chol + rng.normal(0, 0.1, size=n))
    df_reg = pd.DataFrame({"age": age, "chol": chol, "cp": cp, "price": y_reg})
    csv_reg = tmp_path / "housing_smoke.csv"
    df_reg.to_csv(csv_reg, index=False)

    reg_sections = build_tabular_regression_fallback_sections("housing_smoke.csv", {"column_names": list(df_reg.columns)}, "price")
    reg_keys = [s["key"] for s in get_notebook_sections("regression", "tabular")]
    reg_code = "\n\n".join(reg_sections[k] for k in reg_keys)
    ns_reg: dict = {}
    exec(compile(reg_code, "housing_smoke.ipynb", "exec"), ns_reg)
    assert (tmp_path / "regression_bundle.joblib").exists()


def test_upgraded_rag_retrieves_deep_ml_guides():
    from rag.vector_store import reset_vector_store
    from services.rag_service import NOTEBOOK_RAG_MAX_TOKENS, retrieve_ml_context_with_citations

    reset_vector_store()
    assert NOTEBOOK_RAG_MAX_TOKENS >= 1800

    cv_ctx, cv_cites = retrieve_ml_context_with_citations(
        {
            "modality": "image",
            "domain": "computer_vision",
            "problem_type": "computer_vision",
            "is_archive": True,
            "corrupt_count": 2,
            "duplicate_count": 3,
            "class_distribution": {"ants": 124, "bees": 121},
        }
    )
    doc_ids = {c["doc_id"] for c in cv_cites}
    assert "computer_vision_pipeline.txt" in doc_ids
    assert "torch" in cv_ctx.lower()
    assert "regression_pipeline.txt" not in doc_ids


@pytest.mark.asyncio
async def test_complex_eda_service_produces_pro_modality_diagnostics():
    from services.complex_eda_service import compute_complex_eda_async

    assets = [
        {"asset_id": "1", "name": "a1.jpg", "path": "train/ants/a1.jpg", "modality": "image", "label": "ants", "size_bytes": 12000, "width": 500, "height": 400, "channels": 3, "flags": [], "metadata": {"sha256_short": "dup1"}},
        {"asset_id": "2", "name": "a2.jpg", "path": "val/ants/a2.jpg", "modality": "image", "label": "ants", "size_bytes": 12000, "width": 500, "height": 400, "channels": 3, "flags": ["duplicate"], "metadata": {"sha256_short": "dup1"}},
        {"asset_id": "3", "name": "b1.jpg", "path": "train/bees/b1.jpg", "modality": "image", "label": "bees", "size_bytes": 18000, "width": 800, "height": 300, "channels": 4, "flags": [], "metadata": {"sha256_short": "uniq1"}},
    ]
    eda = await compute_complex_eda_async(
        dataset_id="ds-1",
        project_id="proj-1",
        file_name="hymenoptera_data.zip",
        file_size=45_000,
        modality="image",
        summary={"asset_count": 3, "corrupt_count": 0, "duplicate_count": 1, "recommended_input_size": 224},
        assets=assets,
        include_ai=False,
    )
    assert eda["is_complex_modality"] is True
    assert eda["modality_metrics"]["duplicate_audit"]["cross_split_groups"] == 1
    assert "train" in eda["modality_metrics"]["split_class_matrix"]
    assert "val" in eda["modality_metrics"]["split_class_matrix"]
    assert any("cross-split" in i["title"].lower() for i in eda["insights"])
    assert len(eda["quizzes"]) >= 3
    assert len(eda["formulas"]) >= 4
