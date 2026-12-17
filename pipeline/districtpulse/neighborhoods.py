"""Neighborhoods of Los Angeles and San Francisco, for placing budget projects.

Both cities are split among several districts, and budget bills often name a
neighborhood ("Boyle Heights", "the Tenderloin") rather than an address. Each
neighborhood gets the share of its 2020 residents in each district, the same
way cities do.

Sources:
* Los Angeles: County of Los Angeles eGIS, Cities and Communities (Statistical
  Areas), the communities of the City of Los Angeles. Free to use under the
  eGIS terms of use (https://egis-lacounty.hub.arcgis.com/pages/terms-of-use).
* San Francisco: DataSF Analysis Neighborhoods (j2bu-swwd), public domain (PDDL).
"""

from __future__ import annotations

import json

import geopandas as gpd
import pandas as pd

from .boundaries import CHAMBERS
from .crosswalk import BLOCKS_URL, EQUAL_AREA, assign_points, load_blocks
from .download import fetch
from .lookup import MIN_SHARE, normalize
from .paths import BUILD

LA_COMMUNITIES = (
    "https://public.gis.lacounty.gov/public/rest/services/LACounty_Dynamic/Political_Boundaries/MapServer/23/query"
    "?where=LCITY%3D%27Los%20Angeles%27&outFields=COMMUNITY&outSR=4326&f=geojson"
)
SF_NEIGHBORHOODS = "https://data.sf.gov/resource/j2bu-swwd.geojson"
OUT = BUILD / "neighborhoods.json"

# Other names the bills use. Each maps to one or more official names.
ALIASES = {
    "Los Angeles": {
        "Silver Lake": ["Silverlake"],
        "Mid-City": ["Mid-city"],
        "Mount Washington": ["Mt. Washington"],
        "Crenshaw": ["Crenshaw District"],
        "Playa del Rey": ["Playa Del Rey"],
        "Skid Row": ["Downtown"],
        "Downtown Los Angeles": ["Downtown"],
        "Little Tokyo": ["Little Tokyo"],
        "South Los Angeles": None,  # too broad to place
    },
    "San Francisco": {
        "Castro": ["Castro/Upper Market"],
        "Upper Market": ["Castro/Upper Market"],
        "Bayview": ["Bayview Hunters Point"],
        "Hunters Point": ["Bayview Hunters Point"],
        "Sunset": ["Sunset/Parkside", "Inner Sunset"],
        "Parkside": ["Sunset/Parkside"],
        "Richmond District": ["Inner Richmond", "Outer Richmond"],
        "SoMa": ["South of Market"],
        "Fillmore": ["Western Addition"],
        "Ingleside": ["Oceanview/Merced/Ingleside"],
        "Haight": ["Haight Ashbury"],
        "Financial District": ["Financial District/South Beach"],
    },
}

# Official names too generic to find in free text.
SKIP = {"Central", "Downtown", "Exposition", "Melrose", "Crestview", "Longwood", "Alsace", "Brookside",
        "South Park", "Victoria Park", "Hyde Park", "Harvard Park", "Green Meadows", "Mission", "Marina",
        "Portola", "Lakeshore", "Presidio", "Lincoln Park", "Angeles National Forest",
        # Parts of combined San Francisco names that mean something else on their own.
        "Merced", "USF", "Oceanview"}


def _shapes() -> dict[str, gpd.GeoDataFrame]:
    la = gpd.read_file(fetch(LA_COMMUNITIES, "lacounty/la_city_communities.geojson"))
    la = la.rename(columns={"COMMUNITY": "name"}).dissolve("name").reset_index()
    sf = gpd.read_file(fetch(SF_NEIGHBORHOODS, "datasf/analysis_neighborhoods.geojson"))
    sf = sf.rename(columns={"nhood": "name"}).dissolve("name").reset_index()
    return {"Los Angeles": la[["name", "geometry"]], "San Francisco": sf[["name", "geometry"]]}


def build() -> dict:
    """city -> {normalized alias: {"name", "districts"}} for each neighborhood."""
    blocks = load_blocks()
    raw = gpd.read_file(fetch(BLOCKS_URL), columns=["GEOID20", "INTPTLAT20", "INTPTLON20"], read_geometry=False)
    points = gpd.GeoDataFrame(
        {"block": raw["GEOID20"].astype(str)},
        geometry=gpd.points_from_xy(raw["INTPTLON20"].astype(float), raw["INTPTLAT20"].astype(float)),
        crs="EPSG:4269",
    ).to_crs(EQUAL_AREA)
    out: dict[str, dict] = {}
    for city, shapes in _shapes().items():
        shapes = shapes.to_crs(EQUAL_AREA).rename(columns={"name": "id"})
        hood = assign_points(points, shapes)
        df = blocks.assign(hood=hood.values).dropna(subset=["hood"])
        entries: dict[str, dict] = {}
        for name, g in df.groupby("hood"):
            pop = g["pop"].sum()
            weight = g["pop"] if pop > 0 else g["housing"].clip(lower=1)
            districts = {}
            for ch in CHAMBERS:
                w = weight.groupby(g[ch.key]).sum() / weight.sum()
                w = w[w >= MIN_SHARE].sort_values(ascending=False)
                districts[ch.key] = [[d, round(float(s), 3)] for d, s in w.items()]
            entries[name] = {"name": name, "districts": districts}
        table: dict[str, dict] = {}
        for name, e in entries.items():
            if name not in SKIP:
                table[normalize(name)] = {"name": name, "parts": [name]}
                for part in name.split("/"):
                    if part != name and part not in SKIP and len(part) > 3:
                        table.setdefault(normalize(part), {"name": part, "parts": [name]})
        for alias, parts in ALIASES[city].items():
            if parts:
                table[normalize(alias)] = {"name": alias, "parts": [p for p in parts if p in entries]}
            else:
                table.pop(normalize(alias), None)
        out[city] = {
            "hoods": entries,
            "names": {k: v for k, v in table.items() if v["parts"]},
        }
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    return out


def load() -> dict:
    return json.loads(OUT.read_text()) if OUT.exists() else build()


if __name__ == "__main__":
    out = build()
    for city, t in out.items():
        print(city, len(t["hoods"]), "neighborhoods,", len(t["names"]), "names")
    print(out["Los Angeles"]["hoods"]["Boyle Heights"])
    print(out["San Francisco"]["hoods"]["Tenderloin"])
