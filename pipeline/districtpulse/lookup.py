"""District outlines for address lookup on the site's server.

The site turns an address into a point with the Census Geocoder, then finds
the Senate, Assembly and U.S. House districts containing it. The Census
Geocoder knows only the older House map, so the site tests the point against
these outlines itself (the same TIGER/Line 2026 boundaries as the map).

Outlines are simplified to within about 5 meters and rounded to about 1 meter,
small enough to bundle with the server. Written to ``web/data/lookup.json``
(not served to browsers).

Run: ``uv run python -m districtpulse.lookup``
"""

from __future__ import annotations

import json

import geopandas as gpd

from .boundaries import CHAMBERS
from .paths import BUILD, REPO

OUT = REPO / "web" / "data" / "lookup.json"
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
