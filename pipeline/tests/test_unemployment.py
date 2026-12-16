"""Unemployment tests."""

import json

import numpy as np
import pandas as pd
import pytest

from districtpulse import unemployment as u
from districtpulse.paths import WEB_DATA


def test_name_normalization():
    assert u._norm("Arden Arcade CDP") == u._norm("Arden-Arcade CDP")
    assert u._norm("Aromas CDP (Monterey Co)") == "aromas cdp"
    assert u._norm("Angels City city") == "angels city"
    assert u._base("Yountville town") == u._base("Yountville city")


def series(months, values):
    return pd.Series(values, index=months, dtype=float)


def test_change_compares_same_month_a_year_earlier():
    s = series(["2025-08", "2025-09", "2026-08", "2026-09"], [0.05, 0.06, 0.04, 0.05])
    out = u.summarize(s, s * 0 + 1000)
    assert (out["changeFrom"], out["changeTo"]) == ("2025-09", "2026-09")
    assert out["change"] == pytest.approx(-0.01)
    assert out["status"] == "improving"


def test_missing_year_earlier_month_falls_back():
    # No October 2025 (federal shutdown): compare September instead.
    s = series(["2025-09", "2025-11", "2026-09", "2026-10"], [0.05, 0.05, 0.051, 0.06])
    out = u.summarize(s, s * 0 + 1000)
    assert out["month"] == "2026-10" and out["value"] == pytest.approx(0.06)
    assert out["changeTo"] == "2026-09"
    assert out["status"] == "no-clear-change"  # 0.1 point is under the threshold


def test_built_file():
    path = WEB_DATA / "unemployment.json"
    if not path.exists():
        pytest.skip("run `python -m districtpulse.unemployment` first")
    data = json.loads(path.read_text())
    d = data["districts"]
    assert len(d) == 172
    assert all(0 < v["value"] < 0.3 for v in d.values())
    # Labor force is conserved: each chamber adds up to the state (rounding aside).
    state_lf = data["state"]["laborForce"]
    for ch in ("sd", "ad", "ca"):
        total = sum(v["laborForce"] for k, v in d.items() if k.startswith(f"{ch}-"))
        assert total == pytest.approx(state_lf, rel=0.002)
