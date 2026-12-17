"""Home insurance non-renewals by district, from the California Department of
Insurance's residential policy counts by ZIP code.

CDI publishes, per ZIP code and year, the voluntary-market residential
policies that were new, renewed and not renewed (2020-2023 in the current
file). The non-renewal *rate* here is non-renewed / (renewed + non-renewed):
the share of policies up for renewal that weren't renewed. A rate compares
districts of any size; the three-year change in the count is shown too.

ZIP counts go to districts by the share of each ZIP's 2020 residents living
in the district (the same ZIP crosswalk as Zillow rents).

Caveats, shown on the site:
- Counts every non-renewal; CDI says most are started by the homeowner
  (a sale, a switch of insurer), not the insurer.
- Voluntary market only: FAIR Plan and surplus-lines policies aren't
  included, so a move to the FAIR Plan shows up as fewer policies here.
- The older 2015-2021 file counts differently; it isn't joined to this one.

Run: ``uv run python -m districtpulse.insurance``
"""

from __future__ import annotations

import json
from datetime import date

import pandas as pd

from .boundaries import CHAMBERS
from .crosswalk import load_weights
from .download import fetch
from .paths import WEB_DATA

URL = (
    "https://www.insurance.ca.gov/01-consumers/200-wrr/upload/"
    "Residential-Insurance-Voluntary-Market-New-Renew-NonRenew-by-ZIP-2020-2023.xlsx"
)
SOURCE = "California Department of Insurance, residential policies by ZIP code (voluntary market)"
FLAT_PTS = 0.3  # changes in the rate smaller than this (points) count as little change
MIN_POLICIES = 50  # fewest policies up for renewal to show a ZIP's rate


def load(path=None) -> pd.DataFrame:
    """One row per California ZIP and year: new, renewed, nonrenewed."""
    df = pd.read_excel(path or fetch(URL), sheet_name=0)
    df.columns = [str(c).strip() for c in df.columns]
    df = df.rename(columns={"ZIP Code": "zip", "Year": "year", "New": "new", "Renewed": "renewed", "Non-Renewed": "nonrenewed"})
    df["zip"] = pd.to_numeric(df["zip"], errors="coerce").astype("Int64").astype(str).str.zfill(5)
    df = df[df["zip"].between("90001", "96162")]
    df["year"] = df["year"].astype(int)
    for c in ("new", "renewed", "nonrenewed"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0)
    return df[["zip", "year", "new", "renewed", "nonrenewed"]]


def rate(renewed: float, nonrenewed: float) -> float | None:
    total = renewed + nonrenewed
    return nonrenewed / total if total else None


def summarize(by_year: pd.DataFrame) -> dict:
    """Figures for one area from its per-year renewed / nonrenewed counts
    (index: year)."""
    years = sorted(by_year.index)
    latest, previous, base = years[-1], years[-2], years[0]
    r = {y: rate(by_year.at[y, "renewed"], by_year.at[y, "nonrenewed"]) for y in years}
    count_now = float(by_year.at[latest, "nonrenewed"])
    count_base = float(by_year.at[base, "nonrenewed"])
    change_pts = (r[latest] - r[previous]) * 100 if r[latest] is not None and r[previous] is not None else None
    return {
        "rate": r[latest],
        "previous": r[previous],
        "rateBase": r[base],
        "changePts": change_pts,
        "status": None
        if change_pts is None
        else "no-clear-change"
        if abs(change_pts) < FLAT_PTS
        else "worsening"
        if change_pts > 0
        else "improving",
        "nonrenewed": round(count_now),
        "nonrenewedBase": round(count_base),
        "countChange": count_now / count_base - 1 if count_base else None,
        "series": [[str(y), r[y]] for y in years],
    }


def build() -> dict:
    df = load()
    years = sorted(df["year"].unique())
    state = summarize(df.groupby("year")[["renewed", "nonrenewed"]].sum())

    districts: dict[str, dict] = {}
    matched = {}
    for ch in CHAMBERS:
        w = load_weights("zcta", ch.key)
        joined = df.merge(w, left_on="zip", right_on="source", how="inner")
        for col in ("renewed", "nonrenewed"):
            joined[col] = joined[col] * joined["weight"]
        matched[ch.key] = joined.drop_duplicates(["zip", "year"])["nonrenewed"].size
        for district, g in joined.groupby("target"):
            by_year = g.groupby("year")[["renewed", "nonrenewed"]].sum().reindex(years, fill_value=0)
            if by_year["renewed"].iloc[-1] + by_year["nonrenewed"].iloc[-1] < MIN_POLICIES:
                continue
            districts[district] = summarize(by_year)

    # Rank within each chamber: share of the other districts with a lower rate.
    for ch in CHAMBERS:
        keys = [k for k in districts if k.startswith(ch.key + "-") and districts[k]["rate"] is not None]
        for k in keys:
            r = districts[k]["rate"]
            districts[k]["rank"] = round(sum(districts[o]["rate"] < r for o in keys if o != k) / max(len(keys) - 1, 1), 4)

    latest = df[df["year"] == years[-1]]
    zips = {
        z: round(rate(r.renewed, r.nonrenewed), 4)
        for z, r in latest.set_index("zip").iterrows()
        if r.renewed + r.nonrenewed >= MIN_POLICIES
    }

    # Share of non-renewals in ZIPs that the 2020 ZIP crosswalk knows
    # (PO-box and retired ZIP codes have no residents, so they drop out).
    known = set(load_weights("zcta", "ad")["source"])
    coverage = latest[latest["zip"].isin(known)]["nonrenewed"].sum() / latest["nonrenewed"].sum()

    out = {
        "generated": date.today().isoformat(),
        "source": SOURCE,
        "url": URL,
        "latest": str(years[-1]),
        "previous": str(years[-2]),
        "base": str(years[0]),
        "coverage": round(float(coverage), 4),
        "state": state,
        "districts": districts,
        "zips": zips,
    }
    (WEB_DATA / "insurance.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


if __name__ == "__main__":
    out = build()
    s = out["state"]
    print(f"California {out['latest']}: rate {s['rate']:.2%} (prev {s['previous']:.2%}), "
          f"non-renewals {s['nonrenewed']:,} vs {s['nonrenewedBase']:,} in {out['base']} ({s['countChange']:+.1%})")
    print(f"{len(out['districts'])} districts, {len(out['zips'])} ZIPs, coverage {out['coverage']:.1%}")
    for k in ("ad-52", "sd-11", "ad-18", "ad-1", "sd-4"):
        d = out["districts"].get(k)
        if d:
            print(k, f"rate {d['rate']:.2%} chg {d['changePts']:+.2f} pts, count {d['nonrenewed']:,} "
                  f"({d['countChange']:+.1%} since {out['base']})")
