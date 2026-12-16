"""Crosswalk tests: synthetic cases plus checks on the real California build."""

import numpy as np
import pandas as pd
import pytest

from districtpulse import crosswalk
from districtpulse.paths import BUILD


def blocks_frame(rows):
    return pd.DataFrame(rows, columns=["block", "pop", "housing", "ad"])


# Block GEOIDs: 06 037 101110 1 xxx  -> block group 060371011101
BG1 = "060371011101"
BG2 = "060371011102"
BG3 = "060371011103"


def test_weights_split_by_population():
    blocks = blocks_frame(
        [
            (BG1 + "001", 60, 20, "ad-52"),
            (BG1 + "002", 40, 15, "ad-54"),
            (BG2 + "001", 10, 4, "ad-52"),
        ]
    )
    w = crosswalk.build_weights(blocks, "bg", "ad").set_index(["source", "target"])["weight"]
    assert w[(BG1, "ad-52")] == pytest.approx(0.6)
    assert w[(BG1, "ad-54")] == pytest.approx(0.4)
    assert w[(BG2, "ad-52")] == pytest.approx(1.0)


def test_zero_population_falls_back_to_housing_then_block_count():
    blocks = blocks_frame(
        [
            (BG1 + "001", 0, 3, "ad-1"),
            (BG1 + "002", 0, 1, "ad-2"),
            (BG2 + "001", 0, 0, "ad-1"),
            (BG2 + "002", 0, 0, "ad-2"),
            (BG2 + "003", 0, 0, "ad-2"),
        ]
    )
    w = crosswalk.build_weights(blocks, "bg", "ad").set_index(["source", "target"])["weight"]
    assert w[(BG1, "ad-1")] == pytest.approx(0.75)
    assert w[(BG2, "ad-2")] == pytest.approx(2 / 3)


def test_weights_sum_to_one_per_source():
    rng = np.random.default_rng(0)
    rows = []
    for bg in (BG1, BG2, BG3):
        for b in range(5):
            rows.append((f"{bg}{b:03d}", int(rng.integers(0, 50)), int(rng.integers(0, 20)), f"ad-{rng.integers(1, 4)}"))
    w = crosswalk.build_weights(blocks_frame(rows), "bg", "ad")
    assert w.groupby("source")["weight"].sum().to_numpy() == pytest.approx(1.0)


def test_apply_counts_conserves_totals_and_combines_moe():
    weights = pd.DataFrame(
        {"source": [BG1, BG1, BG2], "target": ["a", "b", "a"], "weight": [0.25, 0.75, 1.0]}
    )
    data = pd.DataFrame({"n": [100.0, 40.0], "n_moe": [20.0, 10.0]}, index=[BG1, BG2])
    out = crosswalk.apply_counts(data, weights, ["n"], ["n_moe"])
    assert out.loc["a", "n"] == pytest.approx(65)
    assert out.loc["b", "n"] == pytest.approx(75)
    assert out["n"].sum() == pytest.approx(data["n"].sum())
    assert out.loc["a", "n_moe"] == pytest.approx(np.sqrt(5**2 + 10**2))


# ------------------------------------------------ real California build


@pytest.fixture(scope="module")
def real_weights():
    paths = {k: BUILD / f"xwalk_bg_{k}.parquet" for k in ("sd", "ad", "ca")}
    if not all(p.exists() for p in paths.values()):
        pytest.skip("run `python -m districtpulse.crosswalk` first")
    return {k: pd.read_parquet(p) for k, p in paths.items()}


def test_real_weights_sum_to_one(real_weights):
    for key, w in real_weights.items():
        sums = w.groupby("source")["weight"].sum()
        assert sums.to_numpy() == pytest.approx(1.0, abs=1e-9), key


def test_real_weights_cover_every_district(real_weights):
    sizes = {"sd": 40, "ad": 80, "ca": 52}
    for key, w in real_weights.items():
        assert w["target"].nunique() == sizes[key], key


def test_real_crosswalk_conserves_state_population(real_weights):
    blocks = pd.read_parquet(BUILD / "blocks.parquet")
    state_pop = blocks["pop"].sum()
    assert state_pop == 39_538_223  # 2020 Census, California
    for key, w in real_weights.items():
        assert w["pop"].sum() == state_pop, key


def test_crosswalk_matches_published_district_figures():
    """Run on Senate and Assembly districts, the block-group crosswalk should
    reproduce the Census Bureau's published figures closely."""
    path = BUILD / "crosswalk_validation.csv"
    if not path.exists():
        pytest.skip("run `python -m districtpulse.acs` first")
    v = pd.read_csv(path)
    pov = v[v["metric"] == "poverty_rate"]["diff"].abs()
    inc = v[v["metric"] == "median_income"]["rel_diff"].abs()
    assert pov.median() < 0.001 and pov.max() < 0.005  # points, as shares
    assert inc.median() < 0.01 and inc.max() < 0.03
