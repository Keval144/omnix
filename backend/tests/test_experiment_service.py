import numpy as np
import pandas as pd

from prompts.chat_prompts import build_chat_messages
from services.experiment_service import (
    detect_requested_experiments,
    format_experiments_for_prompt,
    infer_target_column,
    run_experiments_on_dataframe,
)


def _make_cardio_like_df(n_rows: int = 400, imbalance_ratio: float = 0.25) -> pd.DataFrame:
    rng = np.random.default_rng(42)
    age = rng.integers(30, 70, size=n_rows)
    gender = rng.choice([1, 2], size=n_rows, p=[0.6, 0.4])
    ap_hi = rng.normal(125, 18, size=n_rows)
    cholesterol = rng.choice([1, 2, 3], size=n_rows, p=[0.7, 0.2, 0.1])
    y = (rng.random(n_rows) < imbalance_ratio).astype(int)
    # Inject modest real signal so models learn above chance.
    ap_hi = ap_hi + y * 15
    return pd.DataFrame(
        {
            "id": np.arange(n_rows),
            "age": age,
            "gender": gender,
            "ap_hi": ap_hi,
            "cholesterol": cholesterol,
            "cardio": y,
        }
    )


def test_detect_requested_experiments_matches_real_user_prompt():
    prompt = "Does it need smote test it why we are not using xgb it gives me better result and is it biased or not find me"
    detected = detect_requested_experiments(prompt)
    assert "class_balance" in detected
    assert "smote_test" in detected
    assert "model_comparison" in detected
    assert "bias_audit" in detected


def test_detect_requested_experiments_returns_empty_for_general_chat():
    assert detect_requested_experiments("hello, how are you?") == []
    assert detect_requested_experiments("explain gradient descent intuition") == []


def test_infer_target_column_prefers_summary_then_common_name():
    df = _make_cardio_like_df(50)
    assert infer_target_column(df) == "cardio"
    assert infer_target_column(df, summary={"target_column": "cholesterol"}) == "cholesterol"


def test_run_all_classification_experiments_end_to_end():
    df = _make_cardio_like_df(n_rows=400, imbalance_ratio=0.25)
    payload = run_experiments_on_dataframe(
        df,
        experiments=["class_balance", "smote_test", "model_comparison", "bias_audit"],
    )

    assert payload["target_column"] == "cardio"
    assert payload["total_rows"] == 400
    assert "id" in payload["dropped_columns"]

    by_name = {item["experiment"]: item for item in payload["results"]}
    assert set(by_name.keys()) == {"class_balance", "smote_test", "model_comparison", "bias_audit"}

    cb = by_name["class_balance"]
    assert cb["imbalance_ratio"] > 1.5
    assert "0" in cb["distribution"] and "1" in cb["distribution"]

    sm = by_name["smote_test"]
    assert sm["train_rows_after"] > sm["train_rows_before"]
    assert "f1" in sm["without_smote"] and "f1" in sm["with_smote"]
    assert isinstance(sm["smote_helped"], bool)

    mc = by_name["model_comparison"]
    assert len(mc["ranking"]) == 3
    assert mc["best_model"] == mc["ranking"][0]["model"]

    ba = by_name["bias_audit"]
    cols = [g["column"] for g in ba["groups_analyzed"]]
    assert "gender" in cols or "age" in cols

    formatted = format_experiments_for_prompt(payload)
    assert "VERIFIED EXECUTED EXPERIMENT RESULTS" in formatted
    assert "SMOTE Test" in formatted
    assert "Model Comparison" in formatted
    assert "Bias / Subgroup Fairness Audit" in formatted
    assert "Do NOT tell the user to run a script themselves" in formatted


def test_run_experiments_skips_classification_for_continuous_target():
    rng = np.random.default_rng(7)
    df = pd.DataFrame(
        {
            "sqft": rng.uniform(500, 3500, size=100),
            "bedrooms": rng.integers(1, 5, size=100),
            "price": rng.uniform(100_000, 900_000, size=100),
        }
    )
    payload = run_experiments_on_dataframe(
        df,
        experiments=["class_balance", "smote_test"],
        summary={"target_column": "price"},
    )
    experiments = [r["experiment"] for r in payload["results"]]
    assert "note" in experiments
    assert "smote_test" not in experiments


def test_build_chat_messages_includes_experiment_context_without_duplicate_header():
    msgs, system_prompt = build_chat_messages(
        prompt="does it need smote?",
        context="File: cardio.csv",
        experiment_context="=== VERIFIED EXECUTED EXPERIMENT RESULTS ===",
        rag_citations=[{"doc_id": "smote", "title": "Imbalanced Data", "snippet": "Check class ratios."}],
    )
    user_text = msgs[-1]["content"]
    assert user_text.count("User Question:") == 1
    assert "VERIFIED EXECUTED EXPERIMENT RESULTS" in user_text
    assert "Imbalanced Data" in user_text
    assert "never tell the user to run a script themselves" in system_prompt
