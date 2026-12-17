"""Housing permits vs. the state target (RHNA), by district.

Source: California HCD's "6th Cycle RHNA Progress Report" on data.ca.gov: for
each city and unincorporated county area, its Regional Housing Needs
Allocation (RHNA) for the planning period and the homes it has permitted so
far, by income level, from its Housing Element Annual Progress Reports.

"Pace" = homes permitted / (RHNA x share of the planning period elapsed), with
time counted to the end of the latest reporting year (permits are reported
by calendar year; the reports are due each April). 100% means on track.

Districts: every Census block belongs to one jurisdiction (the incorporated
city it is in, or else its county's unincorporated area). Each jurisdiction's
permits and needed-by-now are split among districts by its 2020 population in
each, then summed. Jurisdictions whose planning period ended before the latest
reporting year, or that haven't started their 6th cycle, are left out.

Run: ``uv run python -m districtpulse.housing``
"""

from __future__ import annotations

import json
import os
from datetime import date

import pandas as pd

from .boundaries import CHAMBERS
from .crosswalk import load_blocks
from .download import fetch
from .paths import BUILD, WEB_DATA
from .unemployment import PLACES_URL, _norm

URL = (
    "https://publish.data.ca.gov/dataset/ff082e96-72f7-4443-9747-8b8dadc15671/"
    "resource/1e80a9cf-724c-432d-8374-e9708a6a92dc/download/rhna_progress_6.csv"
)
PAGE = "https://data.ca.gov/dataset/rhna-progress-report"
SOURCE = "California HCD, 6th Cycle RHNA Progress Report (Housing Element Annual Progress Reports)"
LEVELS = {"VLI": "veryLow", "LI": "low", "MOD": "moderate", "ABOVE MOD": "aboveModerate"}

# HCD spellings that differ from Census place names.
ALIASES = {
    "saint helena": "st helena",
    "ventura": "san buenaventura",
    "carmel": "carmel by the sea",
    "paso robles": "el paso de robles",
    "angels camp": "angels",
    "amador": "amador city",
    "cathedral": "cathedral city",
}
# Shares of a jurisdiction smaller than this aren't listed by name.
LIST_MIN_SHARE = 0.05


def latest_report_year(today: date | None = None) -> int:
    """Calendar year of the latest Annual Progress Reports HCD has posted.
    Reports are due April 1 and HCD posts them around the end of June."""
    if os.environ.get("APR_YEAR"):
        return int(os.environ["APR_YEAR"])
    today = today or date.today()
    return today.year - 1 if today >= date(today.year, 7, 1) else today.year - 2


def load(path=None) -> pd.DataFrame:
    df = pd.read_csv(path or fetch(URL, "hcd/rhna_progress_6.csv", refresh=True))
    df.columns = [c.strip() for c in df.columns]
    period = df["Planning Period"].str.split(" - ", expand=True)
    out = pd.DataFrame(
        {
            "name": df["Jurisdiction"].str.strip().str.upper(),
            "start": pd.to_datetime(period[0], format="%m/%d/%Y"),
            "end": pd.to_datetime(period[1], format="%m/%d/%Y"),
        }
    )
    for code, key in LEVELS.items():
        out[f"rhna_{key}"] = pd.to_numeric(df[f"RHNA {code}"], errors="coerce").fillna(0)
        out[f"units_{key}"] = pd.to_numeric(df[f"{code} UNITS"], errors="coerce").fillna(0)
    out["rhna"] = out[[f"rhna_{k}" for k in LEVELS.values()]].sum(axis=1)
    out["units"] = out[[f"units_{k}" for k in LEVELS.values()]].sum(axis=1)
    return out


def elapsed_share(start: pd.Timestamp, end: pd.Timestamp, as_of: pd.Timestamp) -> float:
    return (as_of - start) / (end - start)


def place_codes_incorporated() -> pd.DataFrame:
    """Incorporated city names (normalized) -> place GEOID and county name."""
    p = pd.read_csv(fetch(PLACES_URL, "census/st06_ca_place2020.txt"), sep="|", dtype=str)
    p = p[p["TYPE"] == "INCORPORATED PLACE"]
    base = p["PLACENAME"].str.replace(r" (city|town)$", "", regex=True)
    return pd.DataFrame({"key": base.map(_norm), "place": "06" + p["PLACEFP"], "county": p["COUNTIES"]})


def county_names() -> dict[str, str]:
    features = json.loads((BUILD / "county.geojson").read_text())["features"]
    return {"06" + f["properties"]["county_fips"][-3:]: f["properties"]["county_name"] for f in features}


def block_jurisdictions(hcd: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """Blocks with a ``juris`` column (an HCD jurisdiction name), and HCD
    city names that didn't match a Census place."""
    blocks = load_blocks()
    places = place_codes_incorporated().set_index("key")["place"]
    cities = hcd[~hcd["name"].str.endswith(" COUNTY")]["name"]
    keys = cities.map(lambda n: ALIASES.get(_norm(n), _norm(n)))
    city_place = dict(zip(keys.map(places.get), cities))
    unmatched = cities[keys.map(places.get).isna()].tolist()
    city_place.pop(None, None)

    county_of = county_names()  # "06037" -> "Los Angeles"
    juris = blocks["place"].map(city_place)
    county = blocks["block"].str[:5].map(county_of).str.upper() + " COUNTY"
    # San Francisco is one city-county; HCD lists it as the city.
    county = county.replace("SAN FRANCISCO COUNTY", "SAN FRANCISCO")
    blocks = blocks.assign(juris=juris.fillna(county))
    return blocks, unmatched


def summarize(g: pd.DataFrame) -> dict:
    """Figures for a set of (possibly partial) jurisdictions, with columns
    already multiplied by each one's share."""
    permitted = float(g["units"].sum())
    needed = float(g["needed"].sum())
    low_permitted = float(g["units_veryLow"].sum() + g["units_low"].sum())
    low_needed = float(g["needed_low_income"].sum())
    return {
        "permitted": round(permitted),
        "neededByNow": round(needed),
        "rhna": round(float(g["rhna"].sum())),
        "pace": permitted / needed if needed else None,
        "lowIncomePace": low_permitted / low_needed if low_needed else None,
    }


def active_jurisdictions(hcd: pd.DataFrame, year: int) -> pd.DataFrame:
    """Jurisdictions mid-cycle at the end of ``year``, with homes needed by then."""
    as_of = pd.Timestamp(year=year, month=12, day=31)
    active = hcd[(hcd["start"] < as_of) & (hcd["end"] > as_of) & (hcd["rhna"] > 0)].copy()
    active["elapsed"] = [elapsed_share(s, e, as_of) for s, e in zip(active["start"], active["end"])]
    active["needed"] = active["rhna"] * active["elapsed"]
    active["needed_low_income"] = (active["rhna_veryLow"] + active["rhna_low"]) * active["elapsed"]
    active["ownPace"] = active["units"] / active["needed"]
    return active


def build() -> dict:
    year = latest_report_year()
    hcd = load()
    active = active_jurisdictions(hcd, year)
    skipped = sorted(set(hcd["name"]) - set(active["name"]))

    blocks, unmatched = block_jurisdictions(hcd)
    cols = ["units", "units_veryLow", "units_low", "needed", "needed_low_income", "rhna"]
    juris_pop = blocks.groupby("juris")["pop"].sum()

    districts: dict[str, dict] = {}
    for ch in CHAMBERS:
        pieces = blocks.groupby(["juris", ch.key], as_index=False)["pop"].sum()
        pieces["share"] = pieces["pop"] / pieces["juris"].map(juris_pop)
        pieces["districtShare"] = pieces["pop"] / pieces.groupby(ch.key)["pop"].transform("sum")
        merged = pieces.merge(active, left_on="juris", right_on="name", how="inner")
        for c in cols:
            merged[c] = merged[c] * merged["share"]
        for district, g in merged.groupby(ch.key):
            entry = summarize(g)
            if entry["pace"] is None:
                continue
            listed = g[g["districtShare"] >= LIST_MIN_SHARE].sort_values("districtShare", ascending=False)
            entry["coverage"] = round(float(g["districtShare"].sum()), 4)
            entry["jurisdictions"] = [
                [r.name.title() if not r.name.endswith(" COUNTY") else f"Unincorporated {r.name.title()[:-7]} County",
                 round(float(r.districtShare), 4), round(float(r.ownPace), 4)]
                for r in listed.itertuples()
            ]
            districts[district] = entry

    state = summarize(active.assign(**{c: active[c] for c in cols}))
    out = {
        "generated": date.today().isoformat(),
        "source": SOURCE,
        "url": PAGE,
        "throughYear": str(year),
        "state": state,
        "skipped": skipped,
        "unmatched": unmatched,
        "districts": districts,
    }
    (WEB_DATA / "housing.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


if __name__ == "__main__":
    out = build()
    s = out["state"]
    print(f"Through {out['throughYear']}: California pace {s['pace']:.0%} ({s['permitted']:,} of {s['neededByNow']:,}), "
          f"lower-income {s['lowIncomePace']:.0%}")
    print(f"{len(out['districts'])} districts; skipped {len(out['skipped'])}; unmatched {out['unmatched']}")
    for k in ("ad-52", "sd-11", "ad-18", "ad-4", "ad-7", "ca-34"):
        d = out["districts"].get(k)
        if d:
            print(k, f"pace {d['pace']:.0%} low {d['lowIncomePace']:.0%} cov {d['coverage']:.0%}", d["jurisdictions"][:4])
