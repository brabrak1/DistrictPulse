"""Rent aggregation tests."""

import json

import numpy as np
import pandas as pd
import pytest

from districtpulse import rents
from districtpulse.paths import WEB_DATA


def zori(rows):
    return pd.DataFrame(rows, index=["90001", "90002"], columns=["2026-01", "2026-02", "2026-03"])


def test_latest_level_is_renter_weighted():
    z = zori([[1000, 1000, 1000], [2000, 2000, 2000]])
    s, cov = rents.chained_series(pd.Series({"90001": 3.0, "90002": 1.0}), z)
    assert s["2026-03"] == pytest.approx(1250)
    assert cov == pytest.approx(1.0)


def test_zip_entering_coverage_does_not_create_a_jump():
    # 90002 (expensive) only has data from March. Without chaining, the
    # average would jump from 1000 to 1500 in March.
    z = zori([[1000, 1000, 1000], [np.nan, np.nan, 2000]])
    s, _ = rents.chained_series(pd.Series({"90001": 1.0, "90002": 1.0}), z)
    assert s["2026-02"] == pytest.approx(s["2026-03"])


def test_chain_tracks_growth():
    z = zori([[1000, 1100, 1210], [2000, 2200, 2420]])
    s, _ = rents.chained_series(pd.Series({"90001": 1.0, "90002": 1.0}), z)
    assert s["2026-03"] / s["2026-01"] == pytest.approx(1.21)


def test_low_coverage_is_not_shown():
    z = zori([[1000, 1000, 1000], [np.nan, np.nan, np.nan]])
    s, cov = rents.chained_series(pd.Series({"90001": 1.0, "90002": 4.0}), z)
    assert cov == pytest.approx(0.2)
    assert rents.summarize(s, cov)["value"] is None


def test_built_file_has_every_district():
    path = WEB_DATA / "rents.json"
    if not path.exists():
        pytest.skip("run `python -m districtpulse.rents` first")
    d = json.loads(path.read_text())["districts"]
    assert len(d) == 172
    for v in d.values():
        if v["value"]:
            assert 500 < v["value"] < 10_000
            assert v["coverage"] >= rents.MIN_COVERAGE
