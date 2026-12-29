from services.chat_tools import (
    CHAT_TOOLS,
    build_notebook_action_payload,
    build_tool_router_messages,
    extract_preferences_from_metadata,
    fallback_detect_notebook_preference,
    format_preferences_for_prompt,
    is_generic_notebook_instruction,
    merge_preferences,
    remove_preferences,
)


def test_chat_tools_schema_contains_expected_tools():
    names = {tool["function"]["name"] for tool in CHAT_TOOLS}
    assert names == {
        "run_sql_query",
        "query_dataset",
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


def test_generic_notebook_slop_is_filtered_from_action_payload():
    assert is_generic_notebook_instruction(
        "Apply latest user instructions and remembered preferences to the new notebook version."
    )
    assert is_generic_notebook_instruction(
        "Generate a new notebook version incorporating the latest project preferences."
    )
    assert not is_generic_notebook_instruction(
        "Check age column for invalid values (< 10957 or > 43830 days) before converting to years."
    )

    action = build_notebook_action_payload(
        next_version=3,
        preferences=["Drop scaling for XGBoost (tree models do not need StandardScaler)."],
        summary="Generate a new notebook version incorporating the latest project preferences.",
        instructions=(
            "- Drop scaling for XGBoost (tree models do not need StandardScaler).\n"
            "- Apply latest user instructions and remembered preferences to the new notebook version.\n"
            "- Check age column for invalid values (< 10957 or > 43830 days)."
        ),
    )
    assert "Apply latest user instructions" not in (action["instructions"] or "")
    assert "incorporating the latest project preferences" not in action["summary"]
    lines = (action["instructions"] or "").splitlines()
    assert len(lines) == 2
    assert "Drop scaling for XGBoost" in lines[0]
    assert "Check age column for invalid values" in lines[1]


def test_build_tool_router_messages_preserves_prior_turns_and_dedupes_current():
    history = [
        {"role": "user", "content": "how many ages are invalid"},
        {"role": "assistant", "content": "Check age < 10957 or > 43830 days — 0 invalid rows."},
        {"role": "user", "content": "Add that to next notebook"},
    ]
    msgs = build_tool_router_messages("Add that to next notebook", history)
    assert len(msgs) == 3
    assert msgs[0]["content"] == "how many ages are invalid"
    assert "10957" in msgs[1]["content"]
    assert msgs[2] == {"role": "user", "content": "Add that to next notebook"}


def test_fallback_proposes_notebook_for_add_that_to_next_notebook():
    from services.chat_tools import fallback_detect_notebook_preference

    for prompt in (
        "Add that to next notebook",
        "include XGBoost in the next notebook",
        "spin up the next notebook",
        "put that in v2",
    ):
        _, should_propose = fallback_detect_notebook_preference(prompt)
        assert should_propose is True, f"Expected proposal card for: {prompt!r}"
