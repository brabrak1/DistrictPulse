"""Monthly unemployment per district from California EDD's Local Area
Unemployment Statistics (LAUS).

EDD publishes monthly labor force and unemployment, not seasonally adjusted,
for the state, all 58 counties and about 930 cities and Census places. There
are no district figures, so this module builds them:

1. Each EDD place is matched to its Census place code by name, and to the
   county holding most of its 2020 population.
2. "Balance of county" = county totals minus the listed places in it. It
   belongs to the county's blocks outside those places.
3. Place and balance-of-county counts are split among districts by 2020
   population (blocks), then added up; the rate is unemployed / labor force.

EDD itself estimates places from their county using Census (ACS) shares, so
a district's month-to-month movement mostly follows its counties; levels
differ by place. Figures are not seasonally adjusted, so changes compare the
same month a year earlier.

Run: ``uv run python -m districtpulse.unemployment``
"""

from __future__ import annotations

import io
import json
import re
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import requests

from .boundaries import CHAMBERS, COUNTY_URL, read_zip
from .crosswalk import add_units, load_blocks
from .download import USER_AGENT, fetch
from .paths import BUILD, RAW, WEB_DATA

PACKAGE_URL = "https://data.ca.gov/api/3/action/package_show?id=local-area-unemployment-statistics-laus"
PLACES_URL = "https://www2.census.gov/geo/docs/reference/codes2020/place/st06_ca_place2020.txt"
START = "2018-01"
# Year-over-year moves smaller than this (in rate points, as a share) are
# shown as little change: EDD's place estimates are rounded to the nearest 100.
FLAT = 0.002


def laus_url() -> str:
    meta = requests.get(PACKAGE_URL, timeout=60, headers={"User-Agent": USER_AGENT}).json()
    for r in meta["result"]["resources"]:
        if "Seasonally Adjusted" not in r["name"]:
            return r["url"]
    raise RuntimeError("LAUS resource not found on data.ca.gov")


def load_laus(refresh: bool = False) -> pd.DataFrame:
    """Not seasonally adjusted LAUS rows: area, type, month (YYYY-MM), lf, unemp, status."""
    dest = RAW / "edd" / "laus_monthly.csv"
    if refresh or not dest.exists():
        # The download redirects to a short-lived signed URL: follow it, don't store it.
        r = requests.get(laus_url(), timeout=300, headers={"User-Agent": USER_AGENT})
        r.raise_for_status()
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(r.content)
    df = pd.read_csv(dest, dtype=str)
    df = df[df["Seasonally Adjusted(Y/N)"] == "N"]
    parts = df["Date_Numeric"].str.split("/", expand=True)
    mm, yyyy = parts[0].str.zfill(2), parts[1]
    out = pd.DataFrame(
        {
            "area": df["Area Name"].str.strip(),
            "type": df["Area Type"].str.strip(),
            "month": yyyy + "-" + mm,
            "lf": pd.to_numeric(df["Labor Force"], errors="coerce"),
            "unemp": pd.to_numeric(df["Unemployment"], errors="coerce"),
            "status": df["Status"],
        }
    )
    return out[out["month"] >= START].dropna(subset=["lf", "unemp"])


# EDD names that differ from Census beyond punctuation.
ALIASES = {
    "angels city city": "angels city",
    "eastvale city city": "eastvale city",
    "march afb cdp": "march arb cdp",
}
TYPE_WORDS = re.compile(r" (city|town|cdp)$")


def _norm(name: str) -> str:
    name = re.sub(r"\s*\(.*\)$", "", name)  # "Aromas CDP (Monterey Co)"
    name = name.lower().replace("ñ", "n").replace("-", " ")
    name = re.sub(r"[^a-z0-9 ]", "", name)
    name = re.sub(r"\s+", " ", name).strip()
    return ALIASES.get(name, name)


def _base(name: str) -> str:
    return TYPE_WORDS.sub("", _norm(name))


def place_codes() -> pd.DataFrame:
    """Census place names -> GEOID (``06`` + place code)."""
    path = fetch(PLACES_URL, "census/st06_ca_place2020.txt")
    p = pd.read_csv(path, sep="|", dtype=str)
    return pd.DataFrame({"key": p["PLACENAME"].map(_norm), "place": "06" + p["PLACEFP"]})


def match_places(laus: pd.DataFrame) -> pd.DataFrame:
    """EDD place names with their Census GEOID (NaN if unmatched).

    Matches on the full name ("Arden Arcade CDP" = "Arden-Arcade CDP"), then
    on the name without "city"/"town"/"CDP" if that's unique ("Yountville
    town" = "Yountville city"). If two EDD names land on one place (an old
    CDP and today's city), the one with the latest data is kept."""
    sub = laus[laus["type"] == "Sub-County Place"]
    latest = sub.groupby("area")["month"].max()
    codes = place_codes()
    full = codes.drop_duplicates("key", keep=False).set_index("key")["place"]
    base_keys = codes["key"].map(lambda k: TYPE_WORDS.sub("", k))
    base = codes.assign(b=base_keys).drop_duplicates("b", keep=False).set_index("b")["place"]

    names = latest.index.to_series()
    place = names.map(lambda n: full.get(_norm(n), base.get(_base(n))))
    matched = pd.DataFrame({"area": names.to_numpy(), "place": place.to_numpy(), "latest": latest.to_numpy()})
    matched = matched.sort_values("latest", ascending=False)
    dup = matched["place"].notna() & matched.duplicated("place")
    return matched[~dup].drop(columns="latest").reset_index(drop=True)


def unit_counts(laus: pd.DataFrame):
    """Blocks with a ``unit`` column (listed place or county remainder), and
    monthly labor force and unemployed per unit. Returns (blocks, lf, un,
    months, unmatched place names)."""
    blocks = add_units(load_blocks())
    blocks["county"] = blocks["block"].str[:5]

    places = match_places(laus)
    unmatched = places[places["place"].isna()]["area"].tolist()
    places = places.dropna()
    listed = set(places["place"])

    # Majority county of each place, by 2020 population.
    pc = blocks.dropna(subset=["place"]).groupby(["place", "county"])["pop"].sum().reset_index()
    pc = pc.sort_values("pop", ascending=False).drop_duplicates("place").set_index("place")["county"]
    places["county"] = places["place"].map(pc)

    counties = read_zip(COUNTY_URL)
    counties = counties[counties["STATEFP"] == "06"]
    county_names = pd.Series(
        (counties["STATEFP"] + counties["COUNTYFP"]).to_numpy(),
        index=(counties["NAME"] + " County").to_numpy(),
    )

    months = sorted(laus["month"].unique())
    cty = laus[laus["type"] == "County"].copy()
    cty["county"] = cty["area"].map(county_names)
    cty_lf = cty.pivot_table(index="county", columns="month", values="lf")
    cty_un = cty.pivot_table(index="county", columns="month", values="unemp")

    plc = laus[laus["type"] == "Sub-County Place"].merge(places, on="area")
    plc_lf = plc.pivot_table(index="place", columns="month", values="lf").reindex(columns=months)
    plc_un = plc.pivot_table(index="place", columns="month", values="unemp").reindex(columns=months)
    pcounty = places.set_index("place")["county"]

    # Balance of county = county minus its listed places (never below zero).
    bal_lf = (cty_lf - plc_lf.groupby(pcounty).sum().reindex(cty_lf.index).fillna(0)).clip(lower=0)
    bal_un = (cty_un - plc_un.groupby(pcounty).sum().reindex(cty_un.index).fillna(0)).clip(lower=0)

    # Units: listed places, plus each county's remainder ("bal-06037").
    blocks["unit"] = np.where(
        blocks["place"].isin(listed), blocks["place"], "bal-" + blocks["county"]
    )
    lf = pd.concat([plc_lf, bal_lf.set_axis("bal-" + bal_lf.index)]).fillna(0)
    un = pd.concat([plc_un, bal_un.set_axis("bal-" + bal_un.index)]).fillna(0)

    return blocks, lf, un, months, unmatched


def aggregate(blocks: pd.DataFrame, key: str, lf: pd.DataFrame, un: pd.DataFrame):
    """Labor force and unemployed by ``key`` (a district or ``zcta`` column of
    blocks), splitting each unit by 2020 population."""
    months = list(lf.columns)
    pieces = blocks.dropna(subset=[key]).groupby(["unit", key])["pop"].sum().reset_index()
    pieces["w"] = pieces["pop"] / blocks.groupby("unit")["pop"].sum().reindex(pieces["unit"]).to_numpy()
    pieces = pieces[pieces["w"] > 0]
    d_lf = lf.reindex(pieces["unit"]).to_numpy() * pieces["w"].to_numpy()[:, None]
    d_un = un.reindex(pieces["unit"]).to_numpy() * pieces["w"].to_numpy()[:, None]
    group = pieces[key].to_numpy()
    d_lf = pd.DataFrame(np.nan_to_num(d_lf), columns=months).groupby(group).sum()
    d_un = pd.DataFrame(np.nan_to_num(d_un), columns=months).groupby(group).sum()
    return d_lf, d_un


def build() -> dict:
    laus = load_laus()
    blocks, lf, un, months, unmatched = unit_counts(laus)

    state = laus[laus["type"] == "State"].set_index("month").sort_index()
    state_rate = (state["unemp"] / state["lf"]).reindex(months)

    districts: dict[str, dict] = {}
    for ch in CHAMBERS:
        d_lf, d_un = aggregate(blocks, ch.key, lf, un)
        rate = d_un / d_lf
        for district in rate.index:
            districts[district] = summarize(rate.loc[district], d_lf.loc[district])

    for ch in CHAMBERS:
        vals = {k: v["value"] for k, v in districts.items() if k.startswith(f"{ch.key}-")}
        arr = np.array(list(vals.values()))
        for k, v in vals.items():
            districts[k]["rank"] = round(float((arr < v).sum() / max(len(arr) - 1, 1)), 4)

    latest = months[-1]
    out = {
        "generated": datetime.now(timezone.utc).date().isoformat(),
        "source": "California EDD, Local Area Unemployment Statistics (not seasonally adjusted)",
        "latest": latest,
        "preliminary": bool((laus.loc[laus["month"] == latest, "status"] == "Preliminary").any()),
        "state": summarize(state_rate, state["lf"].reindex(months)),
        "districts": districts,
        "unmatchedPlaces": unmatched,
    }
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    (WEB_DATA / "unemployment.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


def _year_before(month: str) -> str:
    return f"{int(month[:4]) - 1}{month[4:]}"


def summarize(rate: pd.Series, lf: pd.Series) -> dict:
    """Latest rate, and the change from the same month a year earlier.

    If the latest month has no year-earlier figure (EDD has none for October
    2025, when the federal shutdown stopped the national household survey),
    the change uses the latest month that does."""
    rate = rate.dropna()
    latest = rate.index[-1]
    pair = next(
        (m for m in reversed(rate.index) if _year_before(m) in rate.index), None
    )
    change = float(rate[pair] - rate[_year_before(pair)]) if pair else None
    return {
        "value": round(float(rate.iloc[-1]), 4),
        "month": latest,
        "laborForce": int(round(float(lf[latest]), -2)),
        "changeFrom": _year_before(pair) if pair else None,
        "changeTo": pair,
        "change": round(change, 4) if change is not None else None,
        "status": None if change is None else (
            "no-clear-change" if abs(change) < FLAT else ("worsening" if change > 0 else "improving")
        ),
        "series": [[m, round(float(v), 4)] for m, v in rate.items()],
    }


if __name__ == "__main__":
    out = build()
    print(f"Unemployment through {out['latest']} (preliminary: {out['preliminary']})")
    print("Unmatched EDD places:", out["unmatchedPlaces"])
    print("California:", out["state"]["value"], out["state"]["change"], out["state"]["changeTo"])
    for k in ("ad-52", "sd-11", "ca-16", "ad-1", "sd-26"):
        v = out["districts"][k]
        print(k, v["value"], v["changeFrom"], v["changeTo"], v["change"], v["status"], "LF", v["laborForce"])
