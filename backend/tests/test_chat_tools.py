from services.chat_tools import (
    CHAT_TOOLS,
    build_notebook_action_payload,
    extract_preferences_from_metadata,
    fallback_detect_notebook_preference,
    format_preferences_for_prompt,
    merge_preferences,
    remove_preferences,
)


def test_chat_tools_schema_contains_expected_tools():
    names = {tool["function"]["name"] for tool in CHAT_TOOLS}
    assert names == {
        "run_dataset_experiment",
        "save_notebook_preference",
        "remove_notebook_preference",
        "set_project_task",
        "propose_notebook_generation",
    }


def test_preferences_extract_merge_remove_and_dedupe():
    existing = extract_preferences_from_metadata(
        {"notebook_preferences": ["Use XGBoost", "Skip SMOTE", "Use XGBoost"]}
    )
    assert existing == ["Use XGBoost", "Skip SMOTE"]

    merged = merge_preferences(existing, ["use xgboost", "Do not include testing section in v3"])
    assert merged == ["Use XGBoost", "Skip SMOTE", "Do not include testing section in v3"]

    after_remove = remove_preferences(merged, ["smote"])
    assert after_remove == ["Use XGBoost", "Do not include testing section in v3"]

    formatted = format_preferences_for_prompt(merged)
    assert "Remembered Project Preferences" in formatted
    assert "Do not include testing section in v3" in formatted


def test_build_notebook_action_payload_combines_preferences():
    action = build_notebook_action_payload(
        next_version=3,
        title="Generate Notebook v2",
        preferences=["Do not include testing section", "Use XGBoost"],
        summary="Build v3 without testing using XGBoost.",
        target_column="cardio",
    )
    assert action["next_version"] == 3
    assert action["title"] == "Generate Notebook v3"
    assert "Do not include testing section" in action["instructions"]
    assert "Use XGBoost" in action["instructions"]
    assert action["target_column"] == "cardio"


def test_fallback_detect_notebook_preference():
    pref, propose = fallback_detect_notebook_preference(
        "i dont want testing in v3 of notebook"
    )
    assert pref is not None
    assert propose is True

    pref2, propose2 = fallback_detect_notebook_preference("what is gradient boosting?")
    assert pref2 is None
    assert propose2 is False

    pref3, propose3 = fallback_detect_notebook_preference(
        "remember that this is a hospital screening app where recall matters most"
    )
    assert pref3 is not None
    assert propose3 is False
