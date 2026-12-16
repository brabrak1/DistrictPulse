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

import zipfile
from typing import Callable

import geopandas as gpd
import numpy as np
import pandas as pd
import requests

from .boundaries import CHAMBERS, EQUAL_AREA, read_zip
from .download import USER_AGENT, fetch
from .paths import BUILD

BLOCKS_URL = "https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_06_tabblock20.zip"
BLOCKS_PARQUET = BUILD / "blocks.parquet"
# 2020 block -> ZCTA (national, ~1 GB; streamed and filtered to California).
BLOCK_ZCTA_URL = (
    "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_tabblock20_natl.txt"
)
BLOCK_ZCTA_PARQUET = BUILD / "block_zcta.parquet"
# 2020 block assignment file: block -> incorporated place or CDP.
BAF_URL = "https://www2.census.gov/geo/docs/maps-data/data/baf2020/BlockAssign_ST06_CA.zip"

# Source units derived from the block GEOID (SSCCCTTTTTTBBBB).
UNIT_FROM_BLOCK: dict[str, Callable[[pd.Series], pd.Series]] = {
    "county": lambda g: g.str[:5],
    "tract": lambda g: g.str[:11],
    "bg": lambda g: g.str[:12],
}
# Source units stored as columns of the blocks table.
UNIT_COLUMNS = ("zcta", "place")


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


def block_zcta(refresh: bool = False) -> pd.Series:
    """ZCTA for each California block (from the 2020 relationship file).

    ZCTAs are built from whole 2020 blocks; where a block is listed in more
    than one piece we keep the ZCTA with the most land."""
    if BLOCK_ZCTA_PARQUET.exists() and not refresh:
        return pd.read_parquet(BLOCK_ZCTA_PARQUET).set_index("block")["zcta"]
    rows = []
    with requests.get(BLOCK_ZCTA_URL, stream=True, timeout=120, headers={"User-Agent": USER_AGENT}) as r:
        r.raise_for_status()
        lines = r.iter_lines(decode_unicode=False)
        header = next(lines).decode("utf-8-sig").split("|")
        i_z, i_b, i_land = (
            header.index("GEOID_ZCTA5_20"),
            header.index("GEOID_TABBLOCK_20"),
            header.index("AREALAND_PART"),
        )
        for raw in lines:
            f = raw.decode("utf-8").split("|")
            if f[i_b].startswith("06") and f[i_z]:
                rows.append((f[i_b], f[i_z], int(f[i_land] or 0)))
    df = pd.DataFrame(rows, columns=["block", "zcta", "land"])
    df = df.sort_values("land", ascending=False).drop_duplicates("block")[["block", "zcta"]]
    BUILD.mkdir(parents=True, exist_ok=True)
    df.to_parquet(BLOCK_ZCTA_PARQUET, index=False)
    return df.set_index("block")["zcta"]


def block_place() -> pd.Series:
    """Census place GEOID (state + place code, e.g. 0644000) for each block in
    an incorporated place or CDP, from the 2020 block assignment file."""
    with zipfile.ZipFile(fetch(BAF_URL)) as z:
        name = next(n for n in z.namelist() if "INCPLACE_CDP" in n)
        with z.open(name) as f:
            df = pd.read_csv(f, sep="|", dtype=str)
    df = df.dropna(subset=["PLACEFP"])
    return pd.Series("06" + df["PLACEFP"].to_numpy(), index=df["BLOCKID"].to_numpy())


def add_units(blocks: pd.DataFrame, refresh: bool = False) -> pd.DataFrame:
    """Attach ``zcta`` and ``place`` columns (NaN where a block has none)."""
    if all(c in blocks for c in UNIT_COLUMNS) and not refresh:
        return blocks
    blocks = blocks.copy()
    blocks["zcta"] = blocks["block"].map(block_zcta(refresh))
    blocks["place"] = blocks["block"].map(block_place())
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

    ``unit`` may also be a column of ``blocks`` (``zcta``, ``place``); blocks
    with no unit are left out.

    Returns columns ``source``, ``target``, ``weight``, ``pop``.
    """
    source = blocks[unit] if unit in UNIT_COLUMNS else UNIT_FROM_BLOCK[unit](blocks["block"])
    df = pd.DataFrame(
        {
            "source": source,
            "target": blocks[target],
            "pop": blocks["pop"],
            "housing": blocks["housing"],
            "n": 1,
        }
    ).dropna(subset=["source", "target"])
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


SOURCE_UNITS = ("bg", "zcta", "place", "county")


def build_all(refresh: bool = False) -> dict[tuple[str, str], pd.DataFrame]:
    """Unit -> district weights for each source unit and chamber, written to
    data/build/xwalk_{unit}_{chamber}.parquet."""
    blocks = add_units(load_blocks(refresh=refresh), refresh=refresh)
    result = {}
    for unit in SOURCE_UNITS:
        for ch in CHAMBERS:
            w = build_weights(blocks, unit, ch.key)
            w.to_parquet(BUILD / f"xwalk_{unit}_{ch.key}.parquet", index=False)
            result[(unit, ch.key)] = w
    return result


def load_weights(unit: str, chamber: str) -> pd.DataFrame:
    path = BUILD / f"xwalk_{unit}_{chamber}.parquet"
    if not path.exists():
        build_all()
    return pd.read_parquet(path)


if __name__ == "__main__":
    blocks = load_blocks()
    unassigned = blocks[[c.key for c in CHAMBERS]].isna().any(axis=1)
    print(
        f"{len(blocks):,} blocks, population {blocks['pop'].sum():,}; "
        f"{unassigned.sum():,} blocks (population {blocks.loc[unassigned, 'pop'].sum():,}) "
        "outside some district"
    )
    for (unit, key), w in build_all().items():
        split = w.groupby("source").size()
        print(f"{unit} -> {key}: {w['source'].nunique():,} units, {int((split > 1).sum()):,} split across districts")
