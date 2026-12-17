"""Insight rules engine tests."""

import json

import pytest

from districtpulse import insights as ins
from districtpulse.paths import WEB_DATA


def test_rules_file_is_valid():
    config = json.loads(ins.RULES_PATH.read_text())
    ids = [r["id"] for r in config["rules"]]
    assert len(ids) == len(set(ids))
    for rule in config["rules"]:
        assert rule["message"]
        for _, op, _ in rule.get("when", []):
            assert op in ins.OPS, (rule["id"], op)


def test_missing_fact_never_fires():
    assert not ins.holds({}, [["rent.change_pct", ">=", 5]])
    assert ins.holds({"rent": {"change_pct": 6}}, [["rent.change_pct", ">=", 5]])


CONFIG = {
    "max_messages": 3,
    "rules": [
        {"id": "a", "when": [["x.v", ">=", 1]], "message": "A {x.v:.0f}", "score": "x.v", "weight": 1},
        {"id": "b", "when": [["y.v", ">=", 1]], "message": "B {y.v:.0f}", "score": "y.v", "weight": 1},
        {
            "id": "each",
            "for_each": "items",
            "max": 2,
            "when": [["item.n", ">=", 10]],
            "message": "{item.name} {item.n}",
            "score": "item.n",
            "weight": 1,
        },
        {"id": "always", "always": True, "when": [["x.v", ">=", 0]], "message": "Always"},
    ],
}


def test_largest_scores_first_with_always_last_and_capped():
    facts = {
        "x": {"v": 5},
        "y": {"v": 50},
        "items": [{"name": "p", "n": 30}, {"name": "q", "n": 12}, {"name": "r", "n": 40}],
    }
    texts = [m["text"] for m in ins.apply_rules(facts, CONFIG)]
    # Room for 2 scored messages plus the always-shown one.
    assert texts == ["B 50", "r 40", "Always"]


def test_for_each_respects_its_own_max():
    facts = {"items": [{"name": n, "n": 20 + i} for i, n in enumerate("abcd")]}
    config = {**CONFIG, "max_messages": 10}
    texts = [m["text"] for m in ins.apply_rules(facts, config)]
    assert texts == ["d 23", "c 22"]


def test_unemployment_facts_use_points():
    f = ins.unemployment_facts(
        {"value": 0.065, "month": "2026-10", "change": 0.004, "changeFrom": "2025-09", "changeTo": "2026-09"},
        {"value": 0.05},
    )
    assert f["gap_pts"] == pytest.approx(1.5)
    assert f["change_pts"] == pytest.approx(0.4)
    assert f["change_to_label"] == "Sept. 2026"


def test_built_file():
    path = WEB_DATA / "insights.json"
    if not path.exists():
        pytest.skip("run `python -m districtpulse.insights` first")
    data = json.loads(path.read_text())
    for messages in data["districts"].values():
        assert 1 <= len(messages) <= 5
        assert all("{" not in m["text"] for m in messages)
