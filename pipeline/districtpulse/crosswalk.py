"""Population-weighted crosswalks from small Census units to districts.

Every dataset arrives at a different geography (block group, tract, ZIP,
city). This module converts them to districts using 2020 Census block
populations:

    weight(source unit -> district) = population of the unit's blocks inside
                                      the district / population of the unit

So a ZIP 40% inside SD 33 contributes 40% of its counts to SD 33. Weights
for each source unit sum to 1. Units with no residents fall back to housing
units, then to an even split across their blocks' districts.

Blocks nest inside block groups, tracts and counties (their GEOIDs share a
prefix), and every district is built from whole blocks, so assigning each
block to a district by its internal point is exact.

Run: ``uv run python -m districtpulse.crosswalk``
"""

from __future__ import annotations

from typing import Callable

import geopandas as gpd
import numpy as np
import pandas as pd

from .boundaries import CHAMBERS, EQUAL_AREA, read_zip
from .download import fetch
from .paths import BUILD

BLOCKS_URL = "https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_06_tabblock20.zip"
BLOCKS_PARQUET = BUILD / "blocks.parquet"

# Source units derived from the block GEOID (SSCCCTTTTTTBBBB).
UNIT_FROM_BLOCK: dict[str, Callable[[pd.Series], pd.Series]] = {
    "county": lambda g: g.str[:5],
    "tract": lambda g: g.str[:11],
    "bg": lambda g: g.str[:12],
}


# ---------------------------------------------------------------- blocks


def load_blocks(refresh: bool = False) -> pd.DataFrame:
    """2020 Census blocks for California with population, housing units and
    district assignments (columns ``sd``, ``ad``, ``ca``). Cached as Parquet."""
    if BLOCKS_PARQUET.exists() and not refresh:
        return pd.read_parquet(BLOCKS_PARQUET)

    path = fetch(BLOCKS_URL)
    raw = gpd.read_file(
        path,
        columns=["GEOID20", "POP20", "HOUSING20", "INTPTLAT20", "INTPTLON20"],
        read_geometry=False,
    )
    blocks = pd.DataFrame(
        {
            "block": raw["GEOID20"].astype(str),
            "pop": raw["POP20"].astype("int64"),
            "housing": raw["HOUSING20"].astype("int64"),
        }
    )
    points = gpd.GeoDataFrame(
        blocks[["block"]],
        geometry=gpd.points_from_xy(
            raw["INTPTLON20"].astype(float), raw["INTPTLAT20"].astype(float)
        ),
        crs="EPSG:4269",
    ).to_crs(EQUAL_AREA)

    for ch in CHAMBERS:
        blocks[ch.key] = assign_points(points, district_polygons(ch.key))

    BUILD.mkdir(parents=True, exist_ok=True)
    blocks.to_parquet(BLOCKS_PARQUET, index=False)
    return blocks


def district_polygons(chamber: str) -> gpd.GeoDataFrame:
    """Unclipped TIGER district polygons (ids like ``ad-52``), so coastal and
    water blocks still land in a district."""
    ch = next(c for c in CHAMBERS if c.key == chamber)
    raw = read_zip(ch.url)
    numbers = ch.number(raw)
    gdf = gpd.GeoDataFrame(
        {"id": [f"{ch.key}-{n}" for n in numbers]}, geometry=raw.geometry, crs=raw.crs
    )
    return gdf[numbers > 0].to_crs(EQUAL_AREA)


def assign_points(points: gpd.GeoDataFrame, polygons: gpd.GeoDataFrame) -> pd.Series:
    """Id of the polygon containing each point (NaN if none), aligned to ``points``."""
    joined = gpd.sjoin(points, polygons[["id", "geometry"]], how="left", predicate="within")
    # A point on a shared edge can match twice; keep the first match.
    joined = joined[~joined.index.duplicated(keep="first")]
    return joined["id"].reindex(points.index)


# ---------------------------------------------------------------- weights


def build_weights(blocks: pd.DataFrame, unit: str, target: str) -> pd.DataFrame:
    """Crosswalk from a source unit (``bg``, ``tract``, ``county``) to a target
    district column (``sd``, ``ad``, ``ca``).

    Returns columns ``source``, ``target``, ``weight``, ``pop``.
    """
    df = pd.DataFrame(
        {
            "source": UNIT_FROM_BLOCK[unit](blocks["block"]),
            "target": blocks[target],
            "pop": blocks["pop"],
            "housing": blocks["housing"],
            "n": 1,
        }
    ).dropna(subset=["target"])
    pieces = df.groupby(["source", "target"], as_index=False)[["pop", "housing", "n"]].sum()
    return weights_from_pieces(pieces)


def weights_from_pieces(pieces: pd.DataFrame) -> pd.DataFrame:
    """Turn (source, target, pop, housing, n) pieces into weights that sum to 1
    per source: by population, else housing units, else block count."""
    totals = pieces.groupby("source")[["pop", "housing", "n"]].transform("sum")
    weight = np.where(
        totals["pop"] > 0,
        pieces["pop"] / totals["pop"].where(totals["pop"] > 0, 1),
        np.where(
            totals["housing"] > 0,
            pieces["housing"] / totals["housing"].where(totals["housing"] > 0, 1),
            pieces["n"] / totals["n"],
        ),
    )
    out = pieces[["source", "target", "pop"]].copy()
    out["weight"] = weight
    return out[out["weight"] > 0].reset_index(drop=True)


# ---------------------------------------------------------------- applying


def apply_counts(
    data: pd.DataFrame, weights: pd.DataFrame, count_cols: list[str], moe_cols: list[str] = ()
) -> pd.DataFrame:
    """Allocate counts from source units to targets.

    ``data`` is indexed by source id. Counts are multiplied by the weight and
    summed. Margins of error combine as the root of the sum of squared
    weighted MOEs (the Census Bureau's approximation for aggregated counts).
    """
    merged = weights.merge(data, left_on="source", right_index=True, how="inner")
    out = pd.DataFrame(index=pd.Index(sorted(merged["target"].unique()), name="target"))
    for col in count_cols:
        out[col] = (merged[col] * merged["weight"]).groupby(merged["target"]).sum()
    for col in moe_cols:
        out[col] = np.sqrt(((merged[col] * merged["weight"]) ** 2).groupby(merged["target"]).sum())
    return out


def build_all(refresh: bool = False) -> dict[str, pd.DataFrame]:
    """Block group -> district weights for each chamber, written to data/build."""
    blocks = load_blocks(refresh=refresh)
    result = {}
    for ch in CHAMBERS:
        w = build_weights(blocks, "bg", ch.key)
        w.to_parquet(BUILD / f"xwalk_bg_{ch.key}.parquet", index=False)
        result[ch.key] = w
    return result


if __name__ == "__main__":
    blocks = load_blocks()
    unassigned = blocks[[c.key for c in CHAMBERS]].isna().any(axis=1)
    print(
        f"{len(blocks):,} blocks, population {blocks['pop'].sum():,}; "
        f"{unassigned.sum():,} blocks (population {blocks.loc[unassigned, 'pop'].sum():,}) "
        "outside some district"
    )
    for key, w in build_all().items():
        split = w.groupby("source").size()
        print(f"{key}: {w['source'].nunique():,} block groups, {int((split > 1).sum()):,} split across districts")
