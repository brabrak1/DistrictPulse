"""City pages: the six big cities, the districts that overlap them, and their
own figures.

For each city: 2020 population; every Senate, Assembly and U.S. House district
that overlaps it, with the share of the city's residents in it and the share
of the district's residents who live in the city; and citywide figures from
the same sources as the districts:

- Unemployment: EDD publishes these cities directly.
- Rent: Zillow ZIP rents weighted by renter households inside the city.
- Poverty and income: Census ACS block groups, split by population (the same
  method as the 2026 U.S. House districts).
- Insurance non-renewals: CDI ZIP counts split by population.
- Housing permits: the city's own row in HCD's RHNA progress report.
- 311: read by the site straight from 311.json.

Also writes each city's outline (simplified to about 50 m) for the map, to
``city_outlines.geojson``.

Run after unemployment, rents, insurance and housing:
``uv run python -m districtpulse.cities``
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date

import geopandas as gpd
from shapely.ops import unary_union
import pandas as pd

from . import acs, crosswalk, housing, insurance, rents, unemployment
from .boundaries import CHAMBERS
from .crosswalk import add_units, load_blocks
from .download import fetch
from .paths import BUILD, WEB_DATA

PLACES_SHAPES = "https://www2.census.gov/geo/tiger/TIGER2026/PLACE/tl_2026_06_place.zip"


@dataclass(frozen=True)
class City:
    slug: str
    name: str
    place: str  # Census place GEOID
    hcd: str  # name in HCD's progress report
    key311: str | None  # key in 311.json, if the city has 311 data


CITIES = [
    City("los-angeles", "Los Angeles", "0644000", "LOS ANGELES", "los_angeles"),
    City("san-francisco", "San Francisco", "0667000", "SAN FRANCISCO", "san_francisco"),
    City("san-jose", "San Jose", "0668000", "SAN JOSE", "san_jose"),
    City("oakland", "Oakland", "0653000", "OAKLAND", "oakland"),
    City("sacramento", "Sacramento", "0664000", "SACRAMENTO", "sacramento"),
    City("long-beach", "Long Beach", "0643000", "LONG BEACH", None),
]
MIN_SHARE = 0.005  # districts holding less of the city than this aren't listed


def overlaps(blocks: pd.DataFrame, place: str) -> dict:
    inside = blocks[blocks["place"] == place]
    city_pop = inside["pop"].sum()
    out = {}
    for ch in CHAMBERS:
        d_pop = blocks.groupby(ch.key)["pop"].sum()
        g = inside.groupby(ch.key)["pop"].sum().sort_values(ascending=False)
        out[ch.key] = [
            [d, round(float(p / city_pop), 4), round(float(p / d_pop[d]), 4)]
            for d, p in g.items()
            if p / city_pop >= MIN_SHARE
        ]
    return out


def acs_figures(blocks: pd.DataFrame) -> dict:
    blocks = blocks.assign(city=blocks["place"].where(blocks["place"].isin({c.place for c in CITIES})))
    weights = crosswalk.build_weights(blocks, "bg", "city")
    data = acs.load_year(acs.CURRENT)
    bg = data[data.index.str.match(r"^\d{12}$")]
    m = acs.crosswalked_metrics(bg, weights)
    return {
        place: {
            "poverty": {"value": round(float(r.poverty_rate), 4), "moe": round(float(r.poverty_rate_moe), 4)},
            "income": {"value": round(float(r.median_income)), "moe": round(float(r.median_income_moe))},
        }
        for place, r in m.iterrows()
    }


def rent_figures(zori: pd.DataFrame, pieces: pd.DataFrame, place: str) -> dict:
    w = pieces[pieces["place"] == place].groupby("zcta")["renters"].sum()
    return rents.summarize(*rents.chained_series(w, zori))


def insurance_figures(df: pd.DataFrame, blocks: pd.DataFrame, place: str) -> dict | None:
    zpop = blocks.groupby("zcta")["pop"].sum()
    share = (blocks[blocks["place"] == place].groupby("zcta")["pop"].sum() / zpop).dropna()
    rows = df[df["zip"].isin(share.index)].copy()
    if rows.empty:
        return None
    for c in ("renewed", "nonrenewed"):
        rows[c] = rows[c] * rows["zip"].map(share)
    years = sorted(df["year"].unique())
    by_year = rows.groupby("year")[["renewed", "nonrenewed"]].sum().reindex(years, fill_value=0)
    return insurance.summarize(by_year)


def housing_figures(active: pd.DataFrame, name: str) -> dict | None:
    row = active[active["name"] == name]
    if row.empty:
        return None
    s = housing.summarize(row)
    s["planningPeriod"] = [row["start"].iloc[0].date().isoformat(), row["end"].iloc[0].date().isoformat()]
    return s


def outlines(places: set[str]) -> dict:
    shapes = gpd.read_file(fetch(PLACES_SHAPES, "census/tl_2026_06_place.zip"))
    shapes = shapes[shapes["GEOID"].isin(places)].to_crs(4326)
    # City limits run out into the bay and ocean; clip them to the shoreline
    # the map's county layer already uses.
    land = gpd.read_file(BUILD / "county.geojson").to_crs(4326).union_all()
    shapes["geometry"] = shapes.geometry.intersection(land)
    shapes["geometry"] = shapes.geometry.simplify(0.0005, preserve_topology=True)
    out = {}
    for r in shapes.itertuples():
        geo = json.loads(gpd.GeoSeries([r.geometry]).to_json())["features"][0]["geometry"]
        geo["coordinates"] = json.loads(json.dumps(geo["coordinates"]), parse_float=lambda v: round(float(v), 4))
        # Fit the map to the parts that hold the city, not outlying islands
        # (San Francisco's limits take in the Farallon Islands, 30 miles out).
        parts = list(getattr(r.geometry, "geoms", [r.geometry]))
        biggest = max(p.area for p in parts)
        main = unary_union([p for p in parts if p.area >= biggest * 0.01])
        out[r.GEOID] = {"bbox": [round(v, 4) for v in main.bounds], "geometry": geo}
    return out


def build() -> dict:
    blocks = add_units(load_blocks())
    places = {c.place for c in CITIES}

    laus = unemployment.load_laus()
    _, lf, un, _, _ = unemployment.unit_counts(laus)
    zori = rents.load_zori()
    pieces = rents.renter_pieces()
    ins = insurance.load()
    year = housing.latest_report_year()
    active = housing.active_jurisdictions(housing.load(), year)
    census = acs_figures(blocks)
    shapes = outlines(places)

    cities = {}
    for c in CITIES:
        cities[c.slug] = {
            "name": c.name,
            "place": c.place,
            "population": int(blocks.loc[blocks["place"] == c.place, "pop"].sum()),
            "districts": overlaps(blocks, c.place),
            "unemployment": unemployment.summarize(un.loc[c.place] / lf.loc[c.place], lf.loc[c.place])
            if c.place in lf.index
            else None,
            "rent": rent_figures(zori, pieces, c.place),
            "acs": census.get(c.place),
            "insurance": insurance_figures(ins, blocks, c.place),
            "housing": housing_figures(active, c.hcd),
            "key311": c.key311,
            "bbox": shapes[c.place]["bbox"],
        }
    out = {
        "generated": date.today().isoformat(),
        "acsRelease": acs.release_info(acs.CURRENT).label,
        "unemploymentLatest": unemployment.load_laus()["month"].max(),
        "insuranceYear": str(sorted(ins["year"].unique())[-1]),
        "housingThrough": str(year),
        "cities": cities,
    }
    (WEB_DATA / "cities.json").write_text(json.dumps(out, separators=(",", ":")))
    # Names and map bounds only, small enough for the browser (search, map).
    index = [{"slug": k, "name": v["name"], "bbox": v["bbox"]} for k, v in cities.items()]
    (WEB_DATA / "city_index.json").write_text(json.dumps(index, separators=(",", ":")))
    # Outlines for the map, fetched only on city pages.
    features = [
        {"type": "Feature", "properties": {"slug": c.slug, "name": c.name}, "geometry": shapes[c.place]["geometry"]}
        for c in CITIES
    ]
    (WEB_DATA / "city_outlines.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"))
    )
    return out


if __name__ == "__main__":
    out = build()
    for slug, c in out["cities"].items():
        u = c["unemployment"]
        print(
            slug,
            f"pop {c['population']:,}",
            f"unemp {u['value']:.1%}" if u else "unemp -",
            f"rent {c['rent'].get('value')}",
            f"pov {c['acs']['poverty']['value']:.1%} inc {c['acs']['income']['value']:,}" if c["acs"] else "",
            f"ins {c['insurance']['rate']:.1%}" if c["insurance"] else "",
            f"housing {c['housing']['pace']:.0%}" if c["housing"] else "",
            {k: len(v) for k, v in c["districts"].items()},
        )
    print(f"{(WEB_DATA / 'cities.json').stat().st_size / 1e3:.0f} KB")
