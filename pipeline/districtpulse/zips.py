"""ZIP code areas within each district: map pieces and ZIP-level figures.

The district page lets people pick a ZIP code inside the district. This
module writes:

- ``web/public/data/zips_{sd,ad,ca}.pmtiles``: one polygon per (ZIP, district) piece,
  layers ``zip_sd``, ``zip_ad``, ``zip_ca``. Piece ids look like
  ``ad-52~90011``.
- ``web/public/data/zips.json``: each district's ZIP codes (with the share of
  the district's residents in each), and figures for each whole ZIP code:
  unemployment (estimated like districts), Zillow rent, and ACS poverty and
  median income (published for ZCTAs).

ZIP codes are Census ZIP Code Tabulation Areas (ZCTAs), which match USPS
ZIP codes for nearly all residential addresses.

Run: ``uv run python -m districtpulse.zips``
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import geopandas as gpd
import pandas as pd

from . import acs, rents, unemployment
from .boundaries import (
    CHAMBERS,
    EQUAL_AREA,
    build_pmtiles,
    california_outline,
    load_chamber,
    load_scope,
    read_zip,
    write_geojson,
)
from .crosswalk import add_units, load_blocks
from .paths import BUILD, WEB_DATA

ZCTA_URL = "https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip"
# Drop map slivers: pieces smaller than this with no residents.
MIN_EMPTY_PIECE_M2 = 250_000


def zcta_polygons(codes: set[str], outline) -> gpd.GeoDataFrame:
    raw = read_zip(ZCTA_URL)
    raw = raw[raw["ZCTA5CE20"].isin(codes)]
    gdf = gpd.GeoDataFrame({"zcta": raw["ZCTA5CE20"].to_numpy()}, geometry=raw.geometry.to_numpy(), crs=raw.crs)
    gdf = gdf.to_crs(EQUAL_AREA)
    gdf["geometry"] = gdf.geometry.intersection(outline)
    return gdf[~gdf.geometry.is_empty]


def pieces_for(chamber, zctas: gpd.GeoDataFrame, outline, pop: pd.DataFrame) -> gpd.GeoDataFrame:
    """(ZIP, district) pieces with 2020 population, slivers removed."""
    districts = load_chamber(chamber, outline)[["id", "geometry"]]
    pieces = gpd.overlay(zctas, districts, how="intersection", keep_geom_type=True)
    pieces = pieces.dissolve(by=["zcta", "id"], as_index=False)
    pieces = pieces.merge(pop.rename(columns={chamber.key: "id"}), on=["zcta", "id"], how="left")
    pieces["pop"] = pieces["pop"].fillna(0).astype(int)
    pieces = pieces[(pieces["pop"] > 0) | (pieces.geometry.area >= MIN_EMPTY_PIECE_M2)]
    pieces = pieces.rename(columns={"id": "district"})
    pieces["id"] = pieces["district"] + "~" + pieces["zcta"]
    return pieces


def zip_figures(blocks: pd.DataFrame) -> dict[str, dict]:
    """Figures for each whole ZIP code."""
    out: dict[str, dict] = {}

    # Unemployment, estimated the same way as districts.
    laus = unemployment.load_laus()
    ublocks, lf, un, months, _ = unemployment.unit_counts(laus)
    z_lf, z_un = unemployment.aggregate(ublocks, "zcta", lf, un)
    last = months[-1]
    for z in z_lf.index:
        if z_lf.loc[z, last] >= 100:  # too small to say anything below that
            out.setdefault(z, {})["unemployment"] = round(float(z_un.loc[z, last] / z_lf.loc[z, last]), 4)

    # Zillow rent where Zillow publishes the ZIP.
    zori = rents.load_zori()
    latest = zori.columns[-1]
    year_ago = f"{int(latest[:4]) - 1}{latest[4:]}"
    for z, row in zori.iterrows():
        if pd.notna(row[latest]):
            entry = out.setdefault(z, {})
            entry["rent"] = round(float(row[latest]), 0)
            if pd.notna(row.get(year_ago)):
                entry["rentChange"] = round(float(row[latest] / row[year_ago] - 1), 4)

    # ACS published ZCTA figures.
    data = acs.load_year(acs.CURRENT)
    zcta = data[data.index.str.match(r"^\d{5}$")]
    m = acs.published_metrics(zcta)
    for z, row in m.iterrows():
        entry = out.setdefault(z, {})
        entry["population"] = int(row["population"]) if pd.notna(row["population"]) else None
        # Only show estimates whose margin of error is reasonable.
        if pd.notna(row["poverty_rate"]) and row["poverty_rate_moe"] <= 0.1:
            entry["poverty"] = round(float(row["poverty_rate"]), 4)
        if pd.notna(row["median_income"]) and row["median_income"] > 0:
            entry["income"] = round(float(row["median_income"]), 0)

    in_ca = set(blocks["zcta"].dropna())
    return {z: v for z, v in out.items() if z in in_ca}


def build() -> dict:
    blocks = add_units(load_blocks())
    scope = load_scope()
    outline = california_outline(scope["state_fips"])
    zctas = zcta_polygons(set(blocks["zcta"].dropna()), outline)

    layer_files: dict[str, str] = {}
    district_zips: dict[str, list] = {}
    for ch in CHAMBERS:
        pop = blocks.dropna(subset=["zcta", ch.key]).groupby(["zcta", ch.key], as_index=False)["pop"].sum()
        pieces = pieces_for(ch, zctas, outline, pop)
        path = BUILD / f"zip_{ch.key}.geojson"
        write_geojson(pieces, path, ["id", "district", "zcta"])
        layer_files[f"zip_{ch.key}"] = str(path)

        totals = pieces.groupby("district")["pop"].transform("sum")
        pieces["share"] = (pieces["pop"] / totals.where(totals > 0, 1)).round(4)
        for district, g in pieces.sort_values("pop", ascending=False).groupby("district", sort=False):
            district_zips[district] = [[z, s] for z, s in zip(g["zcta"], g["share"]) if s > 0]

    # One file per district type: the map shows one at a time, and a shared
    # file made every tile carry all three (about 3x the download).
    for name, path in layer_files.items():
        build_pmtiles({name: path}, WEB_DATA / f"zips_{name.removeprefix('zip_')}.pmtiles", minimum_zoom=6)
    (WEB_DATA / "zips.pmtiles").unlink(missing_ok=True)

    out = {
        "generated": datetime.now(timezone.utc).date().isoformat(),
        "districts": district_zips,
        "zips": zip_figures(blocks),
    }
    (WEB_DATA / "zips.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


if __name__ == "__main__":
    out = build()
    d = out["districts"]
    print(f"{len(d)} districts; {len(out['zips'])} ZIPs with figures")
    for k in ("ad-52", "sd-11", "ad-1"):
        print(k, len(d[k]), "ZIPs; top:", d[k][:3])
    print("90011:", out["zips"].get("90011"))
