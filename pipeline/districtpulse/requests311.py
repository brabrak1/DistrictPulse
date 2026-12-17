"""311 service requests for Los Angeles, San Francisco, San Jose, Oakland and
Sacramento: download, keep up to date, map categories, place on districts.

Storage
-------
Each city's requests live in ``data/311/<city>.parquet`` (one row per
request, upserted by id), so a daily run only downloads what changed since
the last run (status changes included) and updates existing rows. Times are
stored as naive Pacific local time.

Metrics (per district, per ZIP code and per city)
-------------------------------------------------
- Requests in the last 14 days and the 14 days before, by category.
- Median days to close: requests closed in the last 90 days, from opening to
  closing. The change compares the same 90 days a year earlier; for that
  comparison both periods leave out requests that took over 180 days, since
  the downloaded history doesn't reach far enough back to see all of them
  for last year.
- Monthly median days to close, for the trend chart.

"Last 14 days" ends on each city's latest day of data, since cities publish
on different schedules (Oakland is weekly and runs about two weeks behind).

Run: ``uv run python -m districtpulse.requests311``
"""

from __future__ import annotations

import io
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable

import geopandas as gpd
import numpy as np
import pandas as pd
import requests
import yaml

from .boundaries import CHAMBERS, EQUAL_AREA, load_scope, read_zip
from .crosswalk import BLOCKS_PARQUET, add_units, district_polygons, load_blocks
from .download import USER_AGENT
from .paths import CONFIG, REPO, WEB_DATA

STORE = REPO / "data" / "311"
CATEGORY_MAP_CSV = REPO / "docs" / "311_category_map.csv"
PLACE_URL = "https://www2.census.gov/geo/tiger/TIGER2025/PLACE/tl_2025_06_place.zip"
ZCTA_URL = "https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip"

HISTORY_DAYS = 365 + 90 + 90  # last year's 90-day window, plus requests up to 90 days older
AGE_CAP_DAYS = 180
MIN_CLOSED = 25  # fewest closed requests to report a median
# Requests closed within an hour of opening were closed on intake (referred,
# duplicate, no action): they say nothing about how long work takes.
MIN_CLOSE_DAYS = 1 / 24
MIN_FOR_CHANGE = 10  # fewest requests in the previous 14 days to report a category change
COLUMNS = ["id", "created", "closed", "updated", "status", "raw", "lat", "lon", "closed_ok", "drop"]

SESSION = requests.Session()
SESSION.headers["User-Agent"] = USER_AGENT
if os.environ.get("SOCRATA_APP_TOKEN"):
    SESSION.headers["X-App-Token"] = os.environ["SOCRATA_APP_TOKEN"]


def _get(url: str, **params) -> requests.Response:
    for attempt in range(4):
        try:
            r = SESSION.get(url, params=params, timeout=180)
            if r.status_code < 500:
                r.raise_for_status()
                return r
        except requests.ConnectionError:
            if attempt == 3:
                raise
    r.raise_for_status()
    return r


# ---------------------------------------------------------------- sources


def socrata(domain: str, dataset: str, select: list[str], where: str) -> pd.DataFrame:
    """All rows matching ``where``, as strings, paged by row id."""
    url = f"https://{domain}/resource/{dataset}.csv"
    frames, offset, page = [], 0, 50_000
    while True:
        r = _get(url, **{"$select": ",".join(select), "$where": where, "$order": ":id", "$limit": page, "$offset": offset})
        df = pd.read_csv(io.StringIO(r.text), dtype=str, keep_default_na=False, na_values=[""])
        frames.append(df)
        if len(df) < page:
            break
        offset += page
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame(columns=select)


def _local(ts: pd.Series) -> pd.Series:
    """Socrata floating timestamps (Pacific local) -> naive datetimes."""
    return pd.to_datetime(ts, errors="coerce")


def _socrata_since(updated_since: datetime | None, start: datetime) -> tuple[str, str]:
    """(created filter value, :updated_at filter or '')."""
    created = start.strftime("%Y-%m-%dT00:00:00")
    upd = f" AND :updated_at > '{updated_since.strftime('%Y-%m-%dT%H:%M:%S')}'" if updated_since else ""
    return created, upd


# Los Angeles -------------------------------------------------------------

LA_DOMAIN = "data.lacity.org"
LA_VIEWS = {"2025": "73a2-6ar5", "2026": "2cy6-i7zn"}  # MyLA311 Cases views (new system, since 2025-03-28)
LA_SKIP_TYPES = ["Information-Only", "Feedback", "Program Research", "Service Not Complete"]
LA_DROP_STATUS = {"Cancelled", "Potential Duplicate", "Duplicate Confirm"}
LA_CLOSED_STATUS = {"Closed", "Closed Ext-Referred"}


def la_views(start: datetime) -> dict[str, str]:
    """Known yearly views plus any newer "MyLA311 Cases <year>" in the catalog."""
    views = dict(LA_VIEWS)
    for year in range(2027, datetime.now().year + 2):
        if str(year) in views:
            continue
        r = _get(f"https://{LA_DOMAIN}/api/catalog/v1", domains=LA_DOMAIN, q=f"MyLA311 Cases {year}", limit=10)
        for res in r.json().get("results", []):
            if res["resource"]["name"].strip() == f"MyLA311 Cases {year}":
                views[str(year)] = res["resource"]["id"]
    return {y: v for y, v in views.items() if int(y) >= start.year}


def fetch_la(start: datetime, updated_since: datetime | None) -> pd.DataFrame:
    created, upd = _socrata_since(updated_since, start)
    skip = ",".join(f"'{t}'" for t in LA_SKIP_TYPES)
    fields = ["casenumber", "createddate", "closeddate", "systemmodstamp", "status", "type",
              "geolocation__latitude__s", "geolocation__longitude__s"]
    frames = [
        socrata(LA_DOMAIN, view, fields, f"createddate >= '{created}' AND type not in ({skip}){upd}")
        for view in la_views(start).values()
    ]
    df = pd.concat(frames, ignore_index=True)
    return pd.DataFrame({
        "id": df["casenumber"],
        "created": _local(df["createddate"]),
        "closed": _local(df["closeddate"]),
        "updated": _local(df["systemmodstamp"]),
        "status": df["status"],
        "raw": df["type"],
        "lat": pd.to_numeric(df["geolocation__latitude__s"], errors="coerce"),
        "lon": pd.to_numeric(df["geolocation__longitude__s"], errors="coerce"),
        # "Reported" encampment cases carry a closed date while still open: trust status.
        "closed_ok": df["status"].isin(LA_CLOSED_STATUS),
        "drop": df["status"].isin(LA_DROP_STATUS),
    })


# San Francisco -----------------------------------------------------------

SF_DOMAIN = "data.sf.gov"
SF_DATASET = "vw6y-z8j6"


def fetch_sf(start: datetime, updated_since: datetime | None) -> pd.DataFrame:
    created, upd = _socrata_since(updated_since, start)
    fields = ["service_request_id", "requested_datetime", "closed_date", "updated_datetime",
              "status_description", "status_notes", "service_name", "service_subtype", "lat", "long", "source"]
    df = socrata(SF_DOMAIN, SF_DATASET, fields, f"requested_datetime >= '{created}'{upd}")
    created_ts = _local(df["requested_datetime"])
    closed = _local(df["closed_date"])
    updated = _local(df["updated_datetime"])
    # During daylight time about half of closed dates run an hour past the
    # last update; the last update is the closing time for those.
    closed = closed.where(~(closed > updated), updated)
    lat = pd.to_numeric(df["lat"], errors="coerce")
    lon = pd.to_numeric(df["long"], errors="coerce")
    notes = df["status_notes"].fillna("").str.lower()
    return pd.DataFrame({
        "id": df["service_request_id"],
        "created": created_ts,
        "closed": closed,
        "updated": updated,
        "status": df["status_description"],
        "raw": df["service_name"].fillna("") + " / " + df["service_subtype"].fillna(""),
        "lat": lat.where(lat != 0),
        "lon": lon.where(lon != 0),
        "closed_ok": (df["status_description"] == "Closed") & (closed >= created_ts),
        "drop": (df["source"] == "Test") | notes.str.startswith("case_is_a_duplicate"),
    })


# Oakland -----------------------------------------------------------------

OAK_DOMAIN = "data.oaklandca.gov"
OAK_DATASET = "quth-gb8e"


def fetch_oakland(start: datetime, updated_since: datetime | None) -> pd.DataFrame:
    created, upd = _socrata_since(updated_since, start)
    fields = ["requestid", "datetimeinit", "datetimeclosed", "status", "reqcategory", "description", "srx", "sry"]
    df = socrata(OAK_DOMAIN, OAK_DATASET, fields, f"datetimeinit >= '{created}'{upd}")
    created_ts = _local(df["datetimeinit"])
    closed = _local(df["datetimeclosed"])
    return pd.DataFrame({
        "id": df["requestid"],
        "created": created_ts,
        "closed": closed,
        "updated": pd.NaT,
        "status": df["status"],
        "raw": df["description"].fillna(df["reqcategory"]).fillna(""),
        "lat": pd.to_numeric(df["sry"], errors="coerce"),
        "lon": pd.to_numeric(df["srx"], errors="coerce"),
        "closed_ok": (df["status"] == "CLOSED") & closed.notna(),
        "drop": df["status"].isin(["CANCEL", "DUPLICATE"]),
    })


# Sacramento --------------------------------------------------------------

SAC_URL = "https://services5.arcgis.com/54falWtcpty3V47Z/arcgis/rest/services/SalesForce311_View/FeatureServer/0/query"
SAC_SKIP_LEVEL1 = ["Review", "Escalation", "Web Form", "Community Tag", "Utility Billing", "Business Resources"]


def fetch_sacramento(start: datetime, updated_since: datetime | None) -> pd.DataFrame:
    skip = ",".join(f"'{t}'" for t in SAC_SKIP_LEVEL1)
    where = f"DateCreated >= TIMESTAMP '{start:%Y-%m-%d} 08:00:00' AND CategoryLevel1 NOT IN ({skip})"
    if updated_since:
        utc = updated_since.replace(tzinfo=None) + timedelta(hours=8)  # local -> UTC, conservatively
        where += f" AND DateUpdated >= TIMESTAMP '{utc:%Y-%m-%d %H:%M:%S}'"
    rows, offset = [], 0
    fields = "ReferenceNumber,DateCreated,DateClosed,DateUpdated,PublicStatus,CategoryLevel1,CategoryLevel2"
    while True:
        r = _get(SAC_URL, where=where, outFields=fields, outSR=4326, returnGeometry="true", f="json",
                 orderByFields="OBJECTID", resultOffset=offset, resultRecordCount=2000)
        feats = r.json().get("features", [])
        for f in feats:
            a, g = f["attributes"], f.get("geometry") or {}
            rows.append({**a, "lon": g.get("x"), "lat": g.get("y")})
        if len(feats) < 2000:
            break
        offset += len(feats)
    df = pd.DataFrame(rows)
    if df.empty:
        return pd.DataFrame(columns=COLUMNS)

    def local(ms):  # epoch ms UTC -> naive Pacific
        return (pd.to_datetime(ms, unit="ms", utc=True, errors="coerce")
                .dt.tz_convert("America/Los_Angeles").dt.tz_localize(None))

    closed = local(df["DateClosed"])
    return pd.DataFrame({
        "id": df["ReferenceNumber"].astype(str),
        "created": local(df["DateCreated"]),
        "closed": closed,
        "updated": local(df["DateUpdated"]),
        "status": df["PublicStatus"],
        "raw": df["CategoryLevel1"].fillna("") + " / " + df["CategoryLevel2"].fillna(""),
        "lat": pd.to_numeric(df["lat"], errors="coerce"),
        "lon": pd.to_numeric(df["lon"], errors="coerce"),
        "closed_ok": (df["PublicStatus"] == "CLOSED") & closed.notna(),
        "drop": False,
    })


# San Jose ----------------------------------------------------------------

SJ_PACKAGE = "https://data.sanjoseca.gov/api/3/action/package_show?id=311-service-request-data"
SJ_SEARCH = "https://data.sanjoseca.gov/api/3/action/datastore_search"


def fetch_san_jose(start: datetime, updated_since: datetime | None) -> pd.DataFrame:
    """San Jose can't filter by date on the server: download each needed
    year's resource in full (32,000 rows a page). Past years are frozen after
    year end, so on incremental runs only the current year is fetched."""
    resources = {}
    for res in _get(SJ_PACKAGE).json()["result"]["resources"]:
        m = re.match(r"(\d{4}) Service Requests", res.get("name", ""))
        if m:
            resources[int(m.group(1))] = res["id"]
    years = [y for y in resources if y >= start.year]
    if updated_since:
        years = [y for y in years if y >= updated_since.year]
    frames = []
    for y in sorted(years):
        offset = 0
        while True:
            r = _get(SJ_SEARCH, resource_id=resources[y], limit=32_000, offset=offset)
            recs = r.json()["result"]["records"]
            frames.append(pd.DataFrame(recs))
            if len(recs) < 32_000:
                break
            offset += len(recs)
    df = pd.concat(frames, ignore_index=True)
    fmt = "%m/%d/%Y %I:%M:%S %p"
    created = pd.to_datetime(df["Date Created"], format=fmt, errors="coerce")
    updated = pd.to_datetime(df["Date Last Updated"], format=fmt, errors="coerce")
    is_closed = df["Status"] == "Closed"
    lat = pd.to_numeric(df["Latitude"], errors="coerce")
    lon = pd.to_numeric(df["Longitude"], errors="coerce")
    out = pd.DataFrame({
        "id": df["Incident_ID"].astype(str),
        "created": created,
        # No closed date is published: a closed request's last update is when it closed.
        "closed": updated.where(is_closed),
        "updated": updated,
        "status": df["Status"],
        "raw": df["Service Type"].fillna("") + " / " + df["Category"].fillna(""),
        "lat": lat.where(lat != 0),
        "lon": lon.where(lon != 0),
        "closed_ok": is_closed,
        "drop": False,
    })
    return out[out["created"] >= start]


@dataclass
class City:
    key: str
    name: str
    place: str  # Census place GEOID
    fetch: Callable[[datetime, datetime | None], pd.DataFrame]
    source: str
    terms: str
    note: str = ""


CITIES = [
    City("los_angeles", "Los Angeles", "0644000", fetch_la,
         "MyLA311 Cases (data.lacity.org)", "CC0; credit City of Los Angeles"),
    City("san_francisco", "San Francisco", "0667000", fetch_sf,
         "311 Cases (data.sf.gov)", "PDDL; credit San Francisco 311"),
    City("san_jose", "San Jose", "0668000", fetch_san_jose,
         "311 Service Request Data (data.sanjoseca.gov)", "CC0",
         "San Jose doesn't publish locations for bulky item pickups or about half of its "
         "garbage and recycling requests, so those aren't counted here."),
    City("oakland", "Oakland", "0653000", fetch_oakland,
         "OAK 311 service requests (data.oaklandca.gov)", "Public domain; credit City of Oakland"),
    City("sacramento", "Sacramento", "0664000", fetch_sacramento,
         "311 Calls (City of Sacramento open data)", "No license stated; credit City of Sacramento"),
]


# ---------------------------------------------------------------- store


def update_store(city: City, now: datetime) -> pd.DataFrame:
    """Download new and changed requests and upsert them into the store."""
    STORE.mkdir(parents=True, exist_ok=True)
    path = STORE / f"{city.key}.parquet"
    meta_path = STORE / f"{city.key}.json"
    start = (now - timedelta(days=HISTORY_DAYS)).replace(hour=0, minute=0, second=0, microsecond=0)

    old = pd.read_parquet(path) if path.exists() else None
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    since = datetime.fromisoformat(meta["lastRun"]) - timedelta(days=2) if old is not None and "lastRun" in meta else None

    fresh = city.fetch(start, since)
    fresh = fresh.dropna(subset=["id", "created"])
    if old is not None:
        data = pd.concat([old[~old["id"].isin(fresh["id"])], fresh], ignore_index=True)
    else:
        data = fresh
    data = data[data["created"] >= start].reset_index(drop=True)
    data["closed_ok"] = data["closed_ok"].astype(bool)
    data["drop"] = data["drop"].astype(bool)
    data.to_parquet(path, index=False)
    meta_path.write_text(json.dumps({
        "lastRun": now.isoformat(timespec="seconds"),
        "rows": len(data),
        "fetched": len(fresh),
        "incremental": since is not None,
    }))
    return data


# ---------------------------------------------------------------- categories


def load_category_rules() -> tuple[list[str], dict]:
    with open(CONFIG / "311_categories.yaml") as f:
        cfg = yaml.safe_load(f)
    return cfg["categories"], cfg["cities"]


def categorize(raw: pd.Series, rules: dict) -> pd.Series:
    """Shared category for each raw type; None means excluded."""
    out = {}
    excl = [e.lower() for e in rules.get("exclude", [])]
    ordered = [(cat, [k.lower() for k in kws]) for cat, kws in rules.get("rules", {}).items()]
    for value in raw.dropna().unique():
        v = value.lower()
        if any(e in v for e in excl):
            out[value] = None
            continue
        out[value] = next((cat for cat, kws in ordered if any(k in v for k in kws)), "Other")
    return raw.map(out)


# ---------------------------------------------------------------- places


def assign_areas(df: pd.DataFrame, city: City, polys: dict) -> pd.DataFrame:
    """District ids, ZIP and in-city flag for requests with coordinates."""
    df = df.dropna(subset=["lat", "lon"]).copy()
    pts = gpd.GeoDataFrame(df[[]], geometry=gpd.points_from_xy(df["lon"], df["lat"]), crs="EPSG:4326").to_crs(EQUAL_AREA)
    inside = pts.within(polys["place"][city.place])
    df, pts = df[inside.to_numpy()], pts[inside.to_numpy()]
    for key in ("sd", "ad", "ca", "zcta"):
        joined = gpd.sjoin(pts, polys[key], how="left", predicate="within")
        joined = joined[~joined.index.duplicated(keep="first")]
        df[key] = joined["id"].reindex(pts.index).to_numpy()
    return df


def load_polygons(scope: dict) -> dict:
    polys = {ch.key: district_polygons(ch.key) for ch in CHAMBERS}
    z = read_zip(ZCTA_URL)
    z = z[z["ZCTA5CE20"].str.match(r"^9[0-6]")]
    polys["zcta"] = gpd.GeoDataFrame({"id": z["ZCTA5CE20"].to_numpy()}, geometry=z.geometry.to_numpy(), crs=z.crs).to_crs(EQUAL_AREA)
    places = read_zip(PLACE_URL).to_crs(EQUAL_AREA)
    wanted = {c.place for c in CITIES}
    # 100 m of slack for points geocoded on a boundary street.
    polys["place"] = {g: geom.buffer(100) for g, geom in zip(places["GEOID"], places.geometry) if g in wanted}
    return polys


# ---------------------------------------------------------------- metrics


def _median_days(df: pd.DataFrame) -> float | None:
    if len(df) < MIN_CLOSED:
        return None
    return round(float(df["days"].median()), 1)


def windows(df: pd.DataFrame, as_of: pd.Timestamp) -> dict[str, pd.DataFrame]:
    end = as_of + pd.Timedelta(days=1)
    closed = df[df["closed_ok"] & df["closed"].notna() & (df["days"] >= MIN_CLOSE_DAYS)]
    year_ago = end - pd.Timedelta(days=365)
    capped = closed[closed["days"] <= AGE_CAP_DAYS]
    return {
        "cur14": df[(df["created"] >= end - pd.Timedelta(days=14)) & (df["created"] < end)],
        "prev14": df[(df["created"] >= end - pd.Timedelta(days=28)) & (df["created"] < end - pd.Timedelta(days=14))],
        "closed90": closed[(closed["closed"] >= end - pd.Timedelta(days=90)) & (closed["closed"] < end)],
        "capped90": capped[(capped["closed"] >= end - pd.Timedelta(days=90)) & (capped["closed"] < end)],
        "cappedPrev": capped[(capped["closed"] >= year_ago - pd.Timedelta(days=90)) & (capped["closed"] < year_ago)],
    }


def monthly_series(df: pd.DataFrame, as_of: pd.Timestamp) -> list:
    """Median days to close by month closed (full months only)."""
    closed = df[df["closed_ok"] & df["closed"].notna() & (df["days"] >= MIN_CLOSE_DAYS)]
    month = closed["closed"].dt.strftime("%Y-%m")
    last_full = (as_of.replace(day=1) - pd.Timedelta(days=1)).strftime("%Y-%m")
    med = closed.groupby(month)["days"].agg(["median", "size"])
    med = med[(med["size"] >= MIN_CLOSED) & (med.index <= last_full)]
    # Early months only see requests opened after the history starts, which
    # biases them low: start the series once that history covers 180 days.
    first_ok = (df["created"].min() + pd.Timedelta(days=AGE_CAP_DAYS)).strftime("%Y-%m")
    med = med[med.index >= first_ok]
    return [[m, round(float(v), 1)] for m, v in med["median"].items()]


def build(update: bool = True) -> dict:
    now = datetime.now()
    categories, rules = load_category_rules()
    scope = load_scope()
    polys = load_polygons(scope)

    frames = []
    cities_out: dict[str, dict] = {}
    raw_seen = []
    for city in CITIES:
        path = STORE / f"{city.key}.parquet"
        df = update_store(city, now) if update or not path.exists() else pd.read_parquet(path)
        df = df[~df["drop"]].copy()
        df["category"] = categorize(df["raw"], rules[city.key])
        raw_seen.append(
            df.groupby(["raw"], dropna=False).agg(category=("category", "first"), requests=("id", "size"))
            .reset_index().assign(city=city.name)
        )
        df = df[df["category"].notna()]
        df["days"] = (df["closed"] - df["created"]).dt.total_seconds() / 86400
        df.loc[df["days"] < 0, "closed_ok"] = False
        as_of = df["created"].max().normalize()
        placed = assign_areas(df, city, polys)
        placed["city"] = city.key
        placed["as_of"] = as_of
        frames.append(placed)
        cities_out[city.key] = {
            "name": city.name,
            "asOf": as_of.date().isoformat(),
            "source": city.source,
            "terms": city.terms,
            "note": city.note,
            "requests": int(len(df)),
            "geocoded": round(len(placed) / max(len(df), 1), 3),
            # Citywide figures use mapped requests only, like districts.
            **summarize_parts(placed, categories),
            "series": monthly_series(placed, as_of),
            "responseByCategory": response_by_category(placed),
        }
        print(f"{city.name}: {len(df):,} requests since {df['created'].min():%Y-%m-%d}, "
              f"{len(placed) / max(len(df), 1):.0%} placed, data through {as_of:%Y-%m-%d}")

    pd.concat(raw_seen)[["city", "raw", "category", "requests"]].sort_values(["city", "requests"], ascending=[True, False]) \
        .fillna({"category": "(excluded)"}).to_csv(CATEGORY_MAP_CSV, index=False)

    allreq = pd.concat(frames, ignore_index=True)

    shares_by_district = city_shares()

    districts: dict[str, dict] = {}
    for district, g in (
        (d, g) for ch in CHAMBERS for d, g in allreq.dropna(subset=[ch.key]).groupby(ch.key)
    ):
        shares = shares_by_district.get(district)
        if not shares:
            continue
        primary = shares[0][0]
        prim = g[g["city"] == primary]
        districts[district] = {
            **summarize_parts(g, categories),
            "cities": shares,
            "primaryCity": primary,
            "series": monthly_series(prim, prim["as_of"].iloc[0]) if len(prim) else [],
            # Per category, for the part of the district in its main city
            # (compared with that city's own figures).
            "responseByCategory": response_by_category(prim),
        }

    zips: dict[str, dict] = {}
    for z, g in allreq.dropna(subset=["zcta"]).groupby("zcta"):
        m = summarize_parts(g, categories)
        zips[z] = {"requests14": m["requests14"], "response311": m["response"]}

    out = {
        "generated": datetime.now(timezone.utc).date().isoformat(),
        "categories": categories,
        "cities": cities_out,
        "districts": districts,
        "zips": zips,
    }
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    (WEB_DATA / "311.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


def city_shares() -> dict[str, list]:
    """Share of each district's residents in each covered city, largest
    first. Uses 2020 blocks when they're built; otherwise (e.g. the daily CI
    job) reuses the shares from the previous output, since they don't change."""
    if not BLOCKS_PARQUET.exists():
        prev = json.loads((WEB_DATA / "311.json").read_text())
        return {k: v["cities"] for k, v in prev["districts"].items()}
    blocks = add_units(load_blocks())
    blocks["city"] = blocks["place"].map({c.place: c.key for c in CITIES})
    out = {}
    for ch in CHAMBERS:
        pop = blocks.groupby(ch.key)["pop"].sum()
        city_pop = blocks.dropna(subset=["city"]).groupby([ch.key, "city"])["pop"].sum()
        for district in city_pop.index.get_level_values(0).unique():
            shares = (city_pop[district] / pop[district]).sort_values(ascending=False)
            out[district] = [[c, round(float(v), 3)] for c, v in shares.items() if v > 0.001]
    return out


def response_by_category(g: pd.DataFrame) -> list:
    """[[category, median days to close, closed requests], ...] over the last
    90 days, for categories with enough closed requests."""
    if g.empty:
        return []
    w = windows(g, g["as_of"].iloc[0])["closed90"]
    stats = w.groupby("category")["days"].agg(["median", "size"])
    stats = stats[stats["size"] >= MIN_CLOSED].sort_values("size", ascending=False)
    return [[c, round(float(r["median"]), 1), int(r["size"])] for c, r in stats.iterrows()]


def summarize_parts(g: pd.DataFrame, categories: list[str]) -> dict:
    """Summary over requests from possibly several cities, each city's
    windows ending on its own latest day."""
    pieces = {k: [] for k in ("cur14", "prev14", "closed90", "capped90", "cappedPrev")}
    for _, gc in g.groupby("city"):
        for k, v in windows(gc, gc["as_of"].iloc[0]).items():
            pieces[k].append(v)
    w = {k: pd.concat(v) if v else g.iloc[0:0] for k, v in pieces.items()}
    cur = w["cur14"]["category"].value_counts()
    prev = w["prev14"]["category"].value_counts()
    by_cat = [[c, int(cur.get(c, 0)), int(prev.get(c, 0))] for c in categories if cur.get(c, 0) or prev.get(c, 0)]
    by_cat.sort(key=lambda r: -r[1])
    return {
        "requests14": int(len(w["cur14"])),
        "requestsPrev14": int(len(w["prev14"])),
        "byCategory": by_cat,
        "closed90": int(len(w["closed90"])),
        "response": _median_days(w["closed90"]),
        "responseCapped": _median_days(w["capped90"]),
        "responseCappedPrev": _median_days(w["cappedPrev"]),
    }


if __name__ == "__main__":
    import sys

    out = build(update="--no-update" not in sys.argv)
    for k, c in out["cities"].items():
        print(k, "median", c["response"], "capped", c["responseCapped"], "vs", c["responseCappedPrev"],
              "14d", c["requests14"], "top", c["byCategory"][:3])
    for k in ("ad-52", "sd-11", "ad-18", "ca-34"):
        d = out["districts"].get(k)
        if d:
            print(k, d["primaryCity"], d["cities"], "median", d["response"], "14d", d["requests14"], d["byCategory"][:3])
