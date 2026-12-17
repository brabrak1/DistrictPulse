"""311 tests: category mapping, windows and medians, upserts."""

import json
from datetime import datetime

import pandas as pd
import pytest

from districtpulse import requests311 as r
from districtpulse.paths import WEB_DATA


def test_every_city_has_rules_for_shared_categories_only():
    categories, rules = r.load_category_rules()
    assert categories[-1] == "Other"
    for city in r.CITIES:
        assert city.key in rules, city.key
        for cat in rules[city.key]["rules"]:
            assert cat in categories, (city.key, cat)


def test_categorize_first_match_wins_and_excludes():
    rules = {
        "exclude": ["Information"],
        "rules": {"Illegal dumping": ["dumping"], "Bulky item pickup": ["pickup", "dumping"]},
    }
    raw = pd.Series(["Illegal Dumping Item Pickup", "Item Pickups", "Information-Only", "Noise"])
    assert r.categorize(raw, rules).tolist()[:2] == ["Illegal dumping", "Bulky item pickup"]
    out = r.categorize(raw, rules)
    assert pd.isna(out[2])
    assert out[3] == "Other"


def frame(rows):
    df = pd.DataFrame(rows, columns=["created", "closed", "category", "closed_ok"])
    df["created"] = pd.to_datetime(df["created"])
    df["closed"] = pd.to_datetime(df["closed"])
    df["days"] = (df["closed"] - df["created"]).dt.total_seconds() / 86400
    df["city"] = "x"
    df["as_of"] = pd.Timestamp("2026-12-15")
    return df


def test_windows_count_last_14_days_and_previous_14():
    rows = [("2026-12-15 10:00", None, "Pothole", False)] * 3  # today: in the last 14 days
    rows += [("2026-12-02 00:00", None, "Pothole", False)] * 2  # 14th day back: still in
    rows += [("2026-12-01 23:00", None, "Graffiti removal", False)]  # previous 14 days
    w = r.windows(frame(rows), pd.Timestamp("2026-12-15"))
    assert len(w["cur14"]) == 5
    assert len(w["prev14"]) == 1


def test_median_days_uses_requests_closed_in_last_90_days():
    rows = [("2026-12-01", "2026-12-03", "Pothole", True)] * 20  # 2 days
    rows += [("2026-11-01", "2026-12-11", "Pothole", True)] * 10  # 40 days
    rows += [("2026-01-01", "2026-03-01", "Pothole", True)] * 50  # closed too long ago
    rows += [("2026-12-01", "2026-12-02", "Pothole", False)] * 50  # not really closed
    out = r.summarize_parts(frame(rows), ["Pothole", "Other"])
    assert out["closed90"] == 30
    assert out["response"] == pytest.approx(2.0)


def test_requests_closed_on_intake_are_left_out():
    rows = [("2026-12-01 09:00", "2026-12-01 09:05", "Pothole", True)] * 40  # 5 minutes
    rows += [("2026-12-01 00:00", "2026-12-04 00:00", "Pothole", True)] * 30  # 3 days
    out = r.summarize_parts(frame(rows), ["Pothole"])
    assert out["closed90"] == 30
    assert out["response"] == pytest.approx(3.0)


def test_too_few_closed_requests_gives_no_median():
    rows = [("2026-12-01", "2026-12-03", "Pothole", True)] * (r.MIN_CLOSED - 1)
    assert r.summarize_parts(frame(rows), ["Pothole"])["response"] is None


def test_year_ago_comparison_caps_age():
    rows = [("2026-12-01", "2026-12-05", "Pothole", True)] * 30  # 4 days, now
    rows += [("2025-11-01", "2025-11-07", "Pothole", True)] * 30  # 6 days, a year ago
    rows += [("2025-03-01", "2025-11-10", "Pothole", True)] * 30  # 254 days: past the cap
    out = r.summarize_parts(frame(rows), ["Pothole"])
    assert out["responseCapped"] == pytest.approx(4.0)
    assert out["responseCappedPrev"] == pytest.approx(6.0)


def test_upsert_replaces_changed_rows(tmp_path, monkeypatch):
    monkeypatch.setattr(r, "STORE", tmp_path)
    base = dict(updated=pd.NaT, raw="Pothole", lat=34.0, lon=-118.0, drop=False)
    first = pd.DataFrame([
        {"id": "1", "created": pd.Timestamp("2026-12-01"), "closed": pd.NaT, "status": "Open", "closed_ok": False, **base},
        {"id": "2", "created": pd.Timestamp("2026-12-02"), "closed": pd.NaT, "status": "Open", "closed_ok": False, **base},
    ])
    second = pd.DataFrame([
        {"id": "1", "created": pd.Timestamp("2026-12-01"), "closed": pd.Timestamp("2026-12-04"), "status": "Closed", "closed_ok": True, **base},
    ])
    calls = []

    def fake(start, since):
        calls.append(since)
        return first if len(calls) == 1 else second

    city = r.City("test", "Test", "0600000", fake, "", "")
    r.update_store(city, datetime(2026, 12, 15))
    data = r.update_store(city, datetime(2026, 12, 16))
    assert calls[0] is None and calls[1] is not None  # second run is incremental
    assert len(data) == 2
    row = data.set_index("id").loc["1"]
    assert row["status"] == "Closed" and bool(row["closed_ok"])


def test_built_file():
    path = WEB_DATA / "311.json"
    if not path.exists():
        pytest.skip("run `python -m districtpulse.requests311` first")
    data = json.loads(path.read_text())
    assert set(data["cities"]) == {c.key for c in r.CITIES}
    for c in data["cities"].values():
        assert c["requests14"] > 0
    assert "ad-52" in data["districts"]
