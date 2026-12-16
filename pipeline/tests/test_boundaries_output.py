"""Checks on the boundary pipeline's output (web/public/data/districts.json)."""

import json

import pytest

from districtpulse.paths import WEB_DATA

INDEX = WEB_DATA / "districts.json"
SIZES = {"sd": 40, "ad": 80, "ca": 52}


@pytest.fixture(scope="module")
def index():
    if not INDEX.exists():
        pytest.skip("run `python -m districtpulse.boundaries` first")
    return json.loads(INDEX.read_text())


def test_ids_unique_and_well_formed(index):
    ids = [d["id"] for d in index["districts"]]
    assert len(ids) == len(set(ids))
    for d in index["districts"]:
        assert d["id"] == f'{d["chamber"]}-{d["number"]}'
        assert 1 <= d["number"] <= SIZES[d["chamber"]]


def test_every_district_touches_scope(index):
    for d in index["districts"]:
        assert any(c["inScope"] for c in d["counties"]), d["id"]


def test_county_shares_sum_to_one(index):
    for d in index["districts"]:
        total = sum(c["areaShare"] for c in d["counties"])
        assert total == pytest.approx(1.0, abs=0.01), d["id"]


def test_bbox_inside_california(index):
    for d in index["districts"]:
        minx, miny, maxx, maxy = d["bbox"]
        assert -124.5 < minx < maxx < -114 and 32.5 < miny < maxy < 42.1, d["id"]


def test_known_districts_present(index):
    ids = {d["id"] for d in index["districts"]}
    # Spot checks: an LA Assembly seat, an SF Senate seat, a Sacramento House seat.
    assert {"ad-52", "sd-11", "ca-7"} <= ids
    # Far-north districts are out of scope.
    assert "ad-1" not in ids and "sd-1" not in ids


def test_overlaps_point_to_other_chambers(index):
    ids = {d["id"] for d in index["districts"]}
    for d in index["districts"]:
        for chamber, other in d.get("overlaps", {}).items():
            assert chamber != d["chamber"]
            assert other in ids and other.startswith(chamber + "-")
