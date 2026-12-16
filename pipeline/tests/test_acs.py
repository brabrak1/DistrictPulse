"""ACS formula tests (no downloads needed)."""

import numpy as np
import pandas as pd
import pytest

from districtpulse import acs


def test_geo_keys():
    assert acs.geo_key("0400000US06") == "state"
    assert acs.geo_key("620L900US06052") == "ad-52"
    assert acs.geo_key("610U900US06026") == "sd-26"
    assert acs.geo_key("1500000US060371011101") == "060371011101"
    assert acs.geo_key("5001900US0634") is None
    assert acs.geo_key("620L900US36052") is None  # New York


def test_clean_sentinels():
    df = pd.DataFrame({"x_e001": [5, -666666666], "x_m001": [-555555555, -222222222]})
    out = acs.clean(df)
    assert out.loc[0, "x_m001"] == 0  # controlled estimate: no sampling error
    assert np.isnan(out.loc[1, "x_e001"]) and np.isnan(out.loc[1, "x_m001"])


def test_interpolated_median_inside_bracket():
    counts = np.zeros(16)
    counts[9] = 100  # all households in 50,000-59,999
    assert acs.interpolate_median(counts) == pytest.approx(55_000)


def test_interpolated_median_across_brackets():
    counts = np.zeros(16)
    counts[0] = 40  # 0-9,999
    counts[1] = 20  # 10,000-14,999
    assert acs.interpolate_median(counts) == pytest.approx(30 / 40 * 10_000)


def test_interpolated_median_top_coded():
    counts = np.zeros(16)
    counts[15] = 10
    assert acs.interpolate_median(counts) == 200_000


def test_ratio_moe_proportion_formula():
    # 20 of 100, MOEs 5 and 10: sqrt(25 - 0.04*100)/100
    assert acs.ratio_moe(20.0, 5.0, 100.0, 10.0) == pytest.approx(np.sqrt(21) / 100)


def test_change_significance_uses_overlap():
    diff, sig = acs.change(0.20, 0.01, 0.18, 0.01)
    assert diff == pytest.approx(0.02)
    # MOE of difference = sqrt(1/5) * sqrt(2) * 0.01 ~= 0.0063 < 0.02
    assert sig
    _, sig_small = acs.change(0.185, 0.01, 0.18, 0.01)
    assert not sig_small
