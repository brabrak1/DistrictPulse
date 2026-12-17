"""Typical asking rent per district from Zillow's ZIP-level rent index (ZORI).

Method
------
1. Each ZIP's rent is weighted by its renter households inside the district.
   Renter households (ACS B25003, block groups) are spread to 2020 blocks by
   housing units, and blocks give each (ZIP, district) piece; ZIPs are matched
   to Census ZCTAs by code.
2. The latest month's district rent is the renter-weighted average over ZIPs
   with Zillow data. It's shown only if those ZIPs hold at least
   ``MIN_COVERAGE`` of the district's renter households.
3. Earlier months are chained backward: each month-to-month change uses only
   ZIPs with data in both months, so ZIPs entering Zillow's coverage don't
   create jumps. The chain stops where matched ZIPs fall below
   ``MIN_COVERAGE`` of the latest month's covered renters.

Run: ``uv run python -m districtpulse.rents``
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from . import acs
from .boundaries import CHAMBERS
from .crosswalk import add_units, load_blocks
from .download import fetch
from .paths import BUILD, WEB_DATA

ZORI_URL = (
    "https://files.zillowstatic.com/research/public_csvs/zori/Zip_zori_uc_sfrcondomfr_sm_month.csv"
)
MIN_COVERAGE = 0.5
START = "2018-01"


def load_zori(refresh: bool = False) -> pd.DataFrame:
    """California ZIP rents, wide: index ZIP (5 chars), columns ``YYYY-MM``."""
    path = fetch(ZORI_URL, "zillow/Zip_zori_uc_sfrcondomfr_sm_month.csv", refresh=refresh)
    raw = pd.read_csv(path, dtype={"RegionName": str})
    ca = raw[raw["State"] == "CA"].copy()
    ca.index = ca["RegionName"].str.zfill(5)
    months = [c for c in raw.columns if c[:4].isdigit()]
    wide = ca[months].astype(float)
    wide.columns = [c[:7] for c in months]
    return wide


def renter_pieces(year: int = acs.CURRENT) -> pd.DataFrame:
    """Renter households in each (ZCTA, district) piece, every chamber.

    Columns: zcta, sd, ad, ca, place, renters (one row per block)."""
    blocks = add_units(load_blocks())
    b25003 = acs.clean(acs.read_table("b25003", year))
    bg_renters = b25003["b25003_e003"]
    bg_renters = bg_renters[bg_renters.index.str.len() == 12]

    blocks = blocks.dropna(subset=["zcta"]).copy()
    blocks["bg"] = blocks["block"].str[:12]
    housing_in_bg = blocks.groupby("bg")["housing"].transform("sum")
    share = np.where(housing_in_bg > 0, blocks["housing"] / housing_in_bg.where(housing_in_bg > 0, 1), 0)
    blocks["renters"] = blocks["bg"].map(bg_renters).fillna(0).to_numpy() * share
    return blocks[["zcta", "sd", "ad", "ca", "place", "renters"]]


def chained_series(weights: pd.Series, zori: pd.DataFrame) -> tuple[pd.Series, float]:
    """Renter-weighted, chain-linked rent series for one area.

    ``weights``: renter households by ZIP. Returns (series by month, coverage
    in the latest month as a share of the area's renters)."""
    total = weights.sum()
    if total <= 0:
        return pd.Series(dtype=float), 0.0
    w = weights[weights.index.isin(zori.index)]
    sub = zori.loc[w.index]
    months = list(zori.columns)
    last = months[-1]

    have = sub[last].notna()
    covered = w[have].sum()
    coverage = covered / total
    if covered <= 0:
        return pd.Series(dtype=float), 0.0
    level = float((sub.loc[have, last] * w[have]).sum() / covered)

    out = {last: level}
    for i in range(len(months) - 1, 0, -1):
        cur, prev = months[i], months[i - 1]
        both = sub[cur].notna() & sub[prev].notna()
        if w[both].sum() < MIN_COVERAGE * covered:
            break
        ratio = (sub.loc[both, cur] * w[both]).sum() / (sub.loc[both, prev] * w[both]).sum()
        level = level / ratio
        out[prev] = level
    series = pd.Series(out).sort_index()
    return series[series.index >= START], float(coverage)


def summarize(series: pd.Series, coverage: float) -> dict:
    """Latest level, year-over-year change and coverage for the JSON."""
    if series.empty or coverage < MIN_COVERAGE:
        return {"value": None, "coverage": round(coverage, 3)}
    latest = series.index[-1]
    year_ago = f"{int(latest[:4]) - 1}{latest[4:]}"
    prev = series.get(year_ago)
    return {
        "value": round(float(series.iloc[-1]), 0),
        "month": latest,
        "previous": round(float(prev), 0) if prev is not None else None,
        "change": round(float(series.iloc[-1] / prev - 1), 4) if prev else None,
        "coverage": round(coverage, 3),
        "series": [[m, round(float(v), 0)] for m, v in series.items()],
    }


def build() -> dict:
    zori = load_zori()
    pieces = renter_pieces()

    state_w = pieces.groupby("zcta")["renters"].sum()
    state = summarize(*chained_series(state_w, zori))

    districts: dict[str, dict] = {}
    for ch in CHAMBERS:
        grouped = pieces.dropna(subset=[ch.key]).groupby([ch.key, "zcta"])["renters"].sum()
        for district, w in grouped.groupby(level=0):
            districts[district] = summarize(*chained_series(w.droplevel(0), zori))

    # Rank among districts of the same type that have a value.
    for ch in CHAMBERS:
        vals = {k: v["value"] for k, v in districts.items() if k.startswith(f"{ch.key}-") and v["value"]}
        arr = np.array(list(vals.values()))
        for k, v in vals.items():
            districts[k]["rank"] = round(float((arr < v).sum() / max(len(arr) - 1, 1)), 4)

    latest = zori.columns[-1]
    out = {
        "generated": datetime.now(timezone.utc).date().isoformat(),
        "source": "Zillow Observed Rent Index (ZORI), all homes plus multifamily, smoothed, ZIP level",
        "latest": latest,
        "minCoverage": MIN_COVERAGE,
        "state": state,
        "districts": districts,
    }
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    (WEB_DATA / "rents.json").write_text(json.dumps(out, separators=(",", ":")))
    pd.DataFrame(
        [{"id": k, **{x: v.get(x) for x in ("value", "change", "coverage")}} for k, v in districts.items()]
    ).to_csv(BUILD / "rents_summary.csv", index=False)
    return out


if __name__ == "__main__":
    out = build()
    d = out["districts"]
    shown = sum(1 for v in d.values() if v["value"])
    print(f"Rents through {out['latest']}: {shown} of {len(d)} districts have enough coverage")
    print("California:", out["state"]["value"], "change", out["state"]["change"])
    for k in ("ad-52", "sd-11", "ca-16", "ad-1"):
        v = d[k]
        print(k, v.get("value"), v.get("change"), "coverage", v["coverage"], "months", len(v.get("series", [])))
