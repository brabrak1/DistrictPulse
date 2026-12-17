"""District outlines for address lookup on the site's server.

The site turns an address into a point with the Census Geocoder, then finds
the Senate, Assembly and U.S. House districts containing it. The Census
Geocoder knows only the older House map, so the site tests the point against
these outlines itself (the same TIGER/Line 2026 boundaries as the map).

Outlines are simplified to within about 5 meters and rounded to about 1 meter,
small enough to bundle with the server. Written to ``web/data/lookup.json``
(not served to browsers).

Also writes ``web/data/places.json``: for every California city, town and
census-designated place, and every ZIP code area, the districts covering it
with each one's share of its 2020 population, so search can answer
"Pasadena" or "90814".

Run: ``uv run python -m districtpulse.lookup``
"""

from __future__ import annotations

import json

import re
import unicodedata

import geopandas as gpd
import pandas as pd

from .boundaries import CHAMBERS
from .cities import PLACES_SHAPES
from .crosswalk import build_weights, load_blocks
from .download import fetch
from .paths import BUILD, REPO

OUT = REPO / "web" / "data" / "lookup.json"
PLACES_OUT = REPO / "web" / "data" / "places.json"
MIN_SHARE = 0.005  # leave out districts holding under half a percent
TOLERANCE = 0.00005  # degrees, about 5 m
DIGITS = 5  # about 1 m


def rings(geom) -> list:
    """Polygons as [[outer, hole, ...], ...] with [lon, lat] pairs."""
    polys = [geom] if geom.geom_type == "Polygon" else list(geom.geoms)
    out = []
    for p in polys:
        parts = [p.exterior, *p.interiors]
        out.append([[[round(x, DIGITS), round(y, DIGITS)] for x, y in r.coords] for r in parts])
    return out


def normalize(name: str) -> str:
    """Lowercase letters only, no accents: "La Cañada Flintridge" -> "lacanadaflintridge"."""
    s = unicodedata.normalize("NFD", name)
    return re.sub(r"[^a-z]", "", "".join(c for c in s if not unicodedata.combining(c)).lower())


def shares(xw: pd.DataFrame) -> dict[str, list]:
    """source -> [[district id, share], ...], largest first, tiny slivers dropped."""
    xw = xw[xw["weight"] >= MIN_SHARE].sort_values(["source", "weight"], ascending=[True, False])
    return {src: [[t, round(w, 3)] for t, w in zip(g["target"], g["weight"])] for src, g in xw.groupby("source")}


def place_kind(namelsad: str) -> str:
    for kind in ("city", "town", "CDP"):
        if namelsad.endswith(" " + kind):
            return kind
    return "place"


def build_places() -> dict:
    blocks = load_blocks()
    by_unit: dict[str, dict] = {"place": {}, "zcta": {}}
    for unit in by_unit:
        for ch in CHAMBERS:
            for src, rows in shares(build_weights(blocks, unit, ch.key)).items():
                by_unit[unit].setdefault(src, {})[ch.key] = rows
    names = gpd.read_file(fetch(PLACES_SHAPES, "census/tl_2026_06_place.zip"), ignore_geometry=True)
    places: dict[str, list] = {}
    for r in names.itertuples():
        if r.GEOID not in by_unit["place"]:
            continue  # no 2020 residents
        places.setdefault(normalize(r.NAME), []).append(
            {"name": r.NAME, "kind": place_kind(r.NAMELSAD), "districts": by_unit["place"][r.GEOID]}
        )
    out = {"places": places, "zips": by_unit["zcta"]}
    PLACES_OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    return out


def build() -> dict:
    out: dict = {}
    for ch in CHAMBERS:
        gdf = gpd.read_file(BUILD / f"{ch.key}.geojson").to_crs(4326)
        gdf["geometry"] = gdf.geometry.simplify(TOLERANCE, preserve_topology=True)
        out[ch.key] = [
            {"id": r.id, "bbox": [round(v, DIGITS) for v in r.geometry.bounds], "polygons": rings(r.geometry)}
            for r in gdf.itertuples()
        ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    return out


if __name__ == "__main__":
    out = build()
    print({k: len(v) for k, v in out.items()}, f"{OUT.stat().st_size / 1e6:.1f} MB")
    p = build_places()
    print(len(p["places"]), "place names,", len(p["zips"]), "ZIP codes,", f"{PLACES_OUT.stat().st_size / 1e3:.0f} KB")
    print("pasadena:", p["places"]["pasadena"])
    print("90814:", p["zips"]["90814"])
