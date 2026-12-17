"""Build district and county boundaries for the map.

Steps:
1. Download source boundary files (see docs/sources.md).
2. Clip every layer to California's shoreline so districts don't extend
   into the ocean or the bay on the map.
3. Keep every district statewide; flag the ones that touch an in-scope
   county (first-release coverage).
4. Record every county each district covers (in scope or not).
5. Write GeoJSON per layer, a PMTiles archive (via tippecanoe) and a
   small districts.json index the site loads for search and zooming.

Run: ``uv run python -m districtpulse.boundaries``
"""

from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import dataclass
from datetime import date
from itertools import permutations
from typing import Callable

import geopandas as gpd
import pandas as pd
import yaml

from .download import fetch
from .paths import BUILD, CONFIG, WEB_DATA

# California Albers (meters) for area math.
EQUAL_AREA = "EPSG:3310"
WGS84 = "EPSG:4326"


@dataclass(frozen=True)
class Chamber:
    key: str            # short key used in ids and tile layer names
    label: str          # "Assembly"
    long_name: str      # "Assembly District"
    url: str
    number: Callable[[pd.DataFrame], pd.Series]
    vintage: str


def id_for(chamber: str, number: int) -> str:
    return f"{chamber}-{number}"


def short_label(chamber: str, number: int) -> str:
    return {"sd": f"SD {number}", "ad": f"AD {number}", "ca": f"CA-{number}"}[chamber]


# Source URLs are documented and verified in docs/sources.md.
TIGER_YEAR = "2026"
CB_YEAR = "2025"  # newest cartographic boundary release (GENZ2026 not yet published)
CHAMBERS: list[Chamber] = [
    Chamber(
        key="sd",
        label="Senate",
        long_name="Senate District",
        url=f"https://www2.census.gov/geo/tiger/TIGER{TIGER_YEAR}/SLDU/tl_{TIGER_YEAR}_06_sldu.zip",
        number=lambda df: df["SLDUST"].astype(int),
        vintage=f"TIGER/Line {TIGER_YEAR} (2021 Citizens Redistricting Commission map)",
    ),
    Chamber(
        key="ad",
        label="Assembly",
        long_name="Assembly District",
        url=f"https://www2.census.gov/geo/tiger/TIGER{TIGER_YEAR}/SLDL/tl_{TIGER_YEAR}_06_sldl.zip",
        number=lambda df: df["SLDLST"].astype(int),
        vintage=f"TIGER/Line {TIGER_YEAR} (2021 Citizens Redistricting Commission map)",
    ),
    Chamber(
        key="ca",
        label="U.S. House",
        long_name="Congressional District",
        url=f"https://www2.census.gov/geo/tiger/TIGER{TIGER_YEAR}/CD/tl_{TIGER_YEAR}_06_cd120.zip",
        number=lambda df: df["CD120FP"].astype(int),
        vintage=f"TIGER/Line {TIGER_YEAR}, 120th Congress (Prop 50 / AB 604 map, 2026 elections)",
    ),
]

COUNTY_URL = f"https://www2.census.gov/geo/tiger/TIGER{TIGER_YEAR}/COUNTY/tl_{TIGER_YEAR}_us_county.zip"
STATE_OUTLINE_URL = f"https://www2.census.gov/geo/tiger/GENZ{CB_YEAR}/shp/cb_{CB_YEAR}_us_state_500k.zip"


def load_scope() -> dict:
    with open(CONFIG / "scope.yaml") as f:
        return yaml.safe_load(f)


def read_zip(url: str) -> gpd.GeoDataFrame:
    return gpd.read_file(fetch(url))


def california_outline(state_fips: str) -> gpd.GeoSeries:
    states = read_zip(STATE_OUTLINE_URL)
    ca = states[states["STATEFP"] == state_fips].to_crs(EQUAL_AREA)
    return ca.geometry.union_all()


def load_counties(state_fips: str, outline) -> gpd.GeoDataFrame:
    counties = read_zip(COUNTY_URL)
    counties = counties[counties["STATEFP"] == state_fips].to_crs(EQUAL_AREA)
    counties = counties[["COUNTYFP", "NAME", "geometry"]].rename(
        columns={"COUNTYFP": "county_fips", "NAME": "county_name"}
    )
    counties["geometry"] = counties.geometry.intersection(outline)
    return counties[~counties.geometry.is_empty].reset_index(drop=True)


def load_chamber(ch: Chamber, outline) -> gpd.GeoDataFrame:
    raw = read_zip(ch.url)
    gdf = gpd.GeoDataFrame(
        {
            "chamber": ch.key,
            "number": ch.number(raw),
        },
        geometry=raw.geometry,
        crs=raw.crs,
    ).to_crs(EQUAL_AREA)
    # Drop "ZZ"-style placeholder districts (water-only), if present.
    gdf = gdf[gdf["number"] > 0]
    gdf["geometry"] = gdf.geometry.intersection(outline)
    gdf = gdf[~gdf.geometry.is_empty]
    gdf["id"] = [id_for(ch.key, n) for n in gdf["number"]]
    return gdf.sort_values("number").reset_index(drop=True)


def county_coverage(
    districts: gpd.GeoDataFrame, counties: gpd.GeoDataFrame, min_overlap_m2: float
) -> pd.DataFrame:
    """One row per (district, county) pair with overlap area and share of the district."""
    pieces = gpd.overlay(
        districts[["id", "geometry"]], counties, how="intersection", keep_geom_type=True
    )
    pieces["overlap_m2"] = pieces.geometry.area
    pieces = pieces[pieces["overlap_m2"] >= min_overlap_m2]
    totals = districts.set_index("id").geometry.area
    cov = pieces.groupby(["id", "county_fips", "county_name"], as_index=False)["overlap_m2"].sum()
    cov["area_share"] = cov["overlap_m2"] / cov["id"].map(totals)
    return cov.sort_values(["id", "area_share"], ascending=[True, False])


def write_geojson(gdf: gpd.GeoDataFrame, path, props: list[str]) -> None:
    out = gdf[props + ["geometry"]].to_crs(WGS84)
    out.to_file(path, driver="GeoJSON", COORDINATE_PRECISION=6)


def build() -> None:
    scope = load_scope()
    state_fips = scope["state_fips"]
    scope_fips = {c["fips"] for c in scope["counties"]}
    min_overlap = float(scope.get("min_overlap_m2", 1_000_000))

    BUILD.mkdir(parents=True, exist_ok=True)
    WEB_DATA.mkdir(parents=True, exist_ok=True)

    outline = california_outline(state_fips)
    counties = load_counties(state_fips, outline)
    counties["in_scope"] = counties["county_fips"].isin(scope_fips)

    index: list[dict] = []
    layer_files: dict[str, str] = {}
    kept: dict[str, gpd.GeoDataFrame] = {}
    for ch in CHAMBERS:
        districts = load_chamber(ch, outline)
        cov = county_coverage(districts, counties, min_overlap)
        cov["in_scope"] = cov["county_fips"].isin(scope_fips)
        # Every district statewide is kept (all are clickable); in_scope marks the
        # ones that touch a first-release county and will get data first.
        scope_ids = set(cov.loc[cov["in_scope"], "id"])
        districts = districts.copy()
        districts["in_scope"] = districts["id"].isin(scope_ids)
        districts["label"] = [short_label(ch.key, n) for n in districts["number"]]

        geo = districts.to_crs(WGS84)
        for row, geom4326 in zip(districts.itertuples(), geo.geometry):
            c = cov[cov["id"] == row.id]
            minx, miny, maxx, maxy = geom4326.bounds
            index.append(
                {
                    "id": row.id,
                    "chamber": ch.key,
                    "number": int(row.number),
                    "label": row.label,
                    "name": f"{ch.long_name} {row.number}",
                    "inScope": bool(row.in_scope),
                    "bbox": [round(v, 5) for v in (minx, miny, maxx, maxy)],
                    "counties": [
                        {
                            "fips": r.county_fips,
                            "name": r.county_name,
                            "inScope": bool(r.in_scope),
                            "areaShare": round(float(r.area_share), 4),
                        }
                        for r in c.itertuples()
                    ],
                }
            )

        path = BUILD / f"{ch.key}.geojson"
        write_geojson(districts, path, ["id", "chamber", "number", "label", "in_scope"])
        layer_files[ch.key] = str(path)

        # One label point per district, placed inside the shape.
        labels = districts[["id", "label"]].copy()
        labels = gpd.GeoDataFrame(labels, geometry=districts.geometry.representative_point(), crs=EQUAL_AREA)
        label_path = BUILD / f"{ch.key}_label.geojson"
        write_geojson(labels, label_path, ["id", "label"])
        layer_files[f"{ch.key}_label"] = str(label_path)

        kept[ch.key] = districts
        print(f"{ch.label}: {len(districts)} districts, {int(districts['in_scope'].sum())} in first-release coverage")

    # For each district, the district in each other chamber it overlaps most.
    # The chamber toggle uses this to jump between related districts.
    by_id = {d["id"]: d for d in index}
    for a, b in permutations(kept, 2):
        pairs = gpd.overlay(kept[a][["id", "geometry"]], kept[b][["id", "geometry"]].rename(columns={"id": "other"}),
                            how="intersection", keep_geom_type=True)
        pairs["area"] = pairs.geometry.area
        best = pairs.sort_values("area", ascending=False).drop_duplicates("id")
        for r in best.itertuples():
            by_id[r.id].setdefault("overlaps", {})[b] = r.other

    county_path = BUILD / "county.geojson"
    write_geojson(counties, county_path, ["county_fips", "county_name", "in_scope"])
    layer_files["county"] = str(county_path)

    build_pmtiles(layer_files, WEB_DATA / "boundaries.pmtiles")

    sx0, sy0, sx1, sy1 = counties[counties["in_scope"]].to_crs(WGS84).total_bounds
    meta = {
        "generated": date.today().isoformat(),
        # Home-view extent: the in-scope counties (districts can reach far beyond them).
        "scopeBbox": [round(float(v), 5) for v in (sx0, sy0, sx1, sy1)],
        "sources": {ch.key: ch.vintage for ch in CHAMBERS}
        | {"county": f"TIGER/Line {TIGER_YEAR} counties"},
        "chambers": {ch.key: {"label": ch.label, "longName": ch.long_name} for ch in CHAMBERS},
        "districts": index,
    }
    with open(WEB_DATA / "districts.json", "w") as f:
        json.dump(meta, f, separators=(",", ":"))
    print(f"Wrote {len(index)} districts to {WEB_DATA / 'districts.json'}")


def build_pmtiles(layer_files: dict[str, str], out_path, minimum_zoom: int = 2) -> None:
    if shutil.which("tippecanoe") is None:
        raise SystemExit("tippecanoe is required: brew install tippecanoe")
    cmd = [
        "tippecanoe",
        "-o", str(out_path),
        "--force",
        f"--minimum-zoom={minimum_zoom}",
        "--maximum-zoom=12",
        "--no-feature-limit",
        "--no-tile-size-limit",
        "--detect-shared-borders",
        "--simplification=4",
        "--drop-rate=0",
    ]
    for name, path in layer_files.items():
        cmd += ["-L", f"{name}:{path}"]
    subprocess.run(cmd, check=True)


if __name__ == "__main__":
    build()
