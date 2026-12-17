"""Housing permit pace and insurance non-renewal figures."""

import json
from datetime import date

import pandas as pd
import pytest

from districtpulse import housing, insurance
from districtpulse.paths import WEB_DATA


def test_latest_report_year_switches_in_july(monkeypatch):
    monkeypatch.delenv("APR_YEAR", raising=False)
    assert housing.latest_report_year(date(2026, 6, 30)) == 2024
    assert housing.latest_report_year(date(2026, 7, 1)) == 2025


def test_elapsed_share():
    s = housing.elapsed_share(pd.Timestamp("2023-01-31"), pd.Timestamp("2031-01-31"), pd.Timestamp("2025-12-31"))
    assert s == pytest.approx(0.364, abs=0.001)


def test_housing_summary_pace():
    g = pd.DataFrame(
        {
            "units": [30.0, 10.0],
            "units_veryLow": [2.0, 0.0],
            "units_low": [3.0, 0.0],
            "needed": [100.0, 50.0],
            "needed_low_income": [40.0, 10.0],
            "rhna": [200.0, 100.0],
        }
    )
    s = housing.summarize(g)
    assert s["pace"] == pytest.approx(40 / 150)
    assert s["lowIncomePace"] == pytest.approx(5 / 50)


def test_insurance_rate_and_status():
    by_year = pd.DataFrame(
        {"renewed": [900.0, 880.0, 870.0, 860.0], "nonrenewed": [100.0, 120.0, 130.0, 140.0]},
        index=[2020, 2021, 2022, 2023],
    )
    s = insurance.summarize(by_year)
    assert s["rate"] == pytest.approx(0.14)
    assert s["rateBase"] == pytest.approx(0.10)
    assert s["changePts"] == pytest.approx(1.0)
    assert s["status"] == "worsening"
    assert s["countChange"] == pytest.approx(0.4)


@pytest.mark.parametrize("name", ["housing.json", "insurance.json"])
def test_built_files(name):
    path = WEB_DATA / name
    if not path.exists():
        pytest.skip(f"build {name} first")
    data = json.loads(path.read_text())
    assert len(data["districts"]) == 172
