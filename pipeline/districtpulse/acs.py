"""American Community Survey (ACS) 5-year metrics for every district.

Source: the Census Bureau's table-based summary files (bulk, no API key):
https://www2.census.gov/programs-surveys/acs/summary_file/{year}/table-based-SF/

- Senate and Assembly districts: the Census Bureau's own published estimates.
- U.S. House districts (the 2026 Prop 50 map): Census doesn't publish these
  yet, so they're built from block groups through the population-weighted
  crosswalk. Medians come from the income distribution by interpolation.

Two consecutive releases are loaded so each metric has a change. The releases
overlap by four of five years, so changes are tested for statistical
significance with the Census Bureau's overlapping-period formula.

Run: ``uv run python -m districtpulse.acs``
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
import requests

from . import crosswalk
from .download import USER_AGENT, fetch
from .paths import BUILD, WEB_DATA

SF_URL = (
    "https://www2.census.gov/programs-surveys/acs/summary_file/{year}/"
    "table-based-SF/data/5YRData/acsdt5y{year}-{table}.dat"
)

# 5-year releases, by final year. CURRENT is the newest public release.
CURRENT, PREVIOUS = 2024, 2023
# Years shared by two consecutive 5-year periods (Census significance formula).
OVERLAP = 4 / 5

TABLES = ["b01003", "c17002", "b19001", "b19013", "b25070"]

# CPI-U, U.S. city average, annual average (BLS series CUUR0000SA0).
# Used to put the previous release's dollars in the current release's dollars.
CPI_U = {2023: 304.702, 2024: 313.689}

# Household income brackets in B19001 (_e002.._e017): lower bounds in dollars.
INCOME_BRACKETS = [
    0, 10_000, 15_000, 20_000, 25_000, 30_000, 35_000, 40_000,
    45_000, 50_000, 60_000, 75_000, 100_000, 125_000, 150_000, 200_000,
]

# Census codes in estimate and MOE fields.
MOE_CONTROLLED = -555555555  # estimate is controlled: no sampling error
SENTINELS = {-111111111, -222222222, -333333333, -555555555, -666666666, -888888888, -999999999}

# GEO_ID patterns for the rows we keep (summary level + component + "US" + FIPS).
GEO_PATTERNS = {
    "state": re.compile(r"^0400000US06$"),
    "sd": re.compile(r"^610U\d{3}US06(\d{3})$"),
    "ad": re.compile(r"^620L\d{3}US06(\d{3})$"),
    "bg": re.compile(r"^1500000US(06\d{10})$"),
    # ZCTAs aren't nested in states; California's run 90001-96162.
    "zcta": re.compile(r"^860Z200US(9[0-6]\d{3})$"),
}


# ---------------------------------------------------------------- loading


def read_table(table: str, year: int) -> pd.DataFrame:
    """California rows of one ACS table, indexed by geography key
    (``state``, ``sd-26``, ``ad-52`` or a block group GEOID)."""
    path = fetch(SF_URL.format(year=year, table=table), f"acs/acsdt5y{year}-{table}.dat")
    rows, keys = [], []
    with open(path, encoding="utf-8") as f:
        header = f.readline().rstrip("\n").split("|")
        for line in f:
            if "US06" not in line[:16] and not line.startswith("860Z200US9"):
                continue
            geo, rest = line.split("|", 1)
            key = geo_key(geo)
            if key is None:
                continue
            keys.append(key)
            rows.append(rest.rstrip("\n").split("|"))
    cols = [c.lower() for c in header[1:]]
    df = pd.DataFrame(rows, index=pd.Index(keys, name="geo"), columns=cols)
    return df.apply(pd.to_numeric, errors="coerce")


def geo_key(geo_id: str) -> str | None:
    for kind, pattern in GEO_PATTERNS.items():
        m = pattern.match(geo_id)
        if m:
            if kind == "state":
                return "state"
            if kind in ("bg", "zcta"):
                return m.group(1)
            return f"{kind}-{int(m.group(1))}"
    return None


def clean(df: pd.DataFrame) -> pd.DataFrame:
    """Replace Census sentinel codes: controlled MOEs become 0, others NaN."""
    out = df.copy()
    moe_cols = [c for c in out.columns if "_m" in c]
    for c in moe_cols:
        out.loc[out[c] == MOE_CONTROLLED, c] = 0
    return out.mask(out.isin(SENTINELS))


def load_year(year: int) -> pd.DataFrame:
    frames = [clean(read_table(t, year)) for t in TABLES]
    return pd.concat(frames, axis=1)


# ---------------------------------------------------------------- formulas


def ratio_moe(num, num_moe, den, den_moe):
    """MOE of a proportion num/den (Census formula; falls back to the ratio
    formula when the proportion formula's radicand is negative)."""
    p = num / den
    rad = num_moe**2 - p**2 * den_moe**2
    rad = np.where(rad < 0, num_moe**2 + p**2 * den_moe**2, rad)
    return np.sqrt(rad) / den


def sum_moe(*moes):
    return np.sqrt(sum(np.asarray(m, dtype=float) ** 2 for m in moes))


def interpolate_median(counts: np.ndarray, bounds: list[float] = INCOME_BRACKETS, p: float = 0.5):
    """Linear interpolation of the ``p`` quantile from bracket counts.

    Returns NaN for an empty distribution. If the quantile falls in the
    open-ended top bracket, returns that bracket's lower bound (e.g. 200,000,
    meaning "$200,000 or more").
    """
    counts = np.asarray(counts, dtype=float)
    total = counts.sum()
    if not total > 0:
        return np.nan
    target = p * total
    cum = np.cumsum(counts)
    i = int(np.searchsorted(cum, target, side="left"))
    i = min(i, len(counts) - 1)
    if i == len(counts) - 1:
        return float(bounds[-1])
    lower, upper = bounds[i], bounds[i + 1]
    before = cum[i - 1] if i > 0 else 0.0
    if counts[i] == 0:
        return float(lower)
    return lower + (target - before) / counts[i] * (upper - lower)


def interpolated_median_moe(counts: np.ndarray, moes: np.ndarray, total_moe: float) -> float:
    """Approximate 90% MOE of an interpolated median.

    The MOE of the share of households below the median is derived from the
    bracket MOEs (proportion formula), then carried through the interpolation:
    MOE = (median at 50% + share MOE  -  median at 50% - share MOE) / 2.
    """
    counts = np.asarray(counts, dtype=float)
    moes = np.asarray(moes, dtype=float)
    total = counts.sum()
    if not total > 0:
        return np.nan
    cum = np.cumsum(counts)
    i = min(int(np.searchsorted(cum, 0.5 * total)), len(counts) - 1)
    below = cum[i - 1] if i > 0 else 0.0
    frac = (0.5 * total - below) / counts[i] if counts[i] > 0 else 0.0
    below_moe = np.sqrt((moes[:i] ** 2).sum() + (frac * moes[i]) ** 2)
    share_moe = float(ratio_moe(0.5 * total, below_moe, total, total_moe))
    lo = interpolate_median(counts, p=max(0.5 - share_moe, 0.0))
    hi = interpolate_median(counts, p=min(0.5 + share_moe, 1.0))
    return (hi - lo) / 2


# ---------------------------------------------------------------- metrics


def base_metrics(df: pd.DataFrame) -> pd.DataFrame:
    """Population, poverty rate and rent burden from counts (works for
    published geographies and for crosswalked sums alike)."""
    out = pd.DataFrame(index=df.index)
    out["population"] = df["b01003_e001"]
    out["population_moe"] = df["b01003_m001"]

    below = df["c17002_e002"] + df["c17002_e003"]
    below_moe = sum_moe(df["c17002_m002"], df["c17002_m003"])
    out["poverty_rate"] = below / df["c17002_e001"]
    out["poverty_rate_moe"] = ratio_moe(below, below_moe, df["c17002_e001"], df["c17002_m001"])

    burden_cols = [f"b25070_e{n:03d}" for n in range(7, 11)]
    burden = df[burden_cols].sum(axis=1)
    burden_moe = sum_moe(*[df[c.replace("_e", "_m")] for c in burden_cols])
    renters = df["b25070_e001"] - df["b25070_e011"]
    renters_moe = sum_moe(df["b25070_m001"], df["b25070_m011"])
    out["rent_burden_rate"] = burden / renters
    out["rent_burden_rate_moe"] = ratio_moe(burden, burden_moe, renters, renters_moe)
    return out


def published_metrics(df: pd.DataFrame) -> pd.DataFrame:
    """Metrics for geographies the Census Bureau publishes (state, SD, AD)."""
    out = base_metrics(df)
    out["median_income"] = df["b19013_e001"]
    out["median_income_moe"] = df["b19013_m001"]
    out["method"] = "published"
    return out


def crosswalked_metrics(bg: pd.DataFrame, weights: pd.DataFrame) -> pd.DataFrame:
    """Metrics for districts built from block groups."""
    est = [c for c in bg.columns if "_e" in c and not c.startswith("b19013")]
    moe = [c for c in bg.columns if "_m" in c and not c.startswith("b19013")]
    agg = crosswalk.apply_counts(bg[est + moe].fillna(0), weights, est, moe)
    out = base_metrics(agg)
    bracket_e = [f"b19001_e{n:03d}" for n in range(2, 18)]
    bracket_m = [c.replace("_e", "_m") for c in bracket_e]
    out["median_income"] = [interpolate_median(r) for r in agg[bracket_e].to_numpy()]
    out["median_income_moe"] = [
        interpolated_median_moe(e, m, t)
        for e, m, t in zip(agg[bracket_e].to_numpy(), agg[bracket_m].to_numpy(), agg["b19001_m001"])
    ]
    out["method"] = "crosswalk"
    return out


METRICS = ["population", "poverty_rate", "rent_burden_rate", "median_income"]
# Direction that counts as improvement for each metric (+1 up is good, -1 down is good).
GOOD_DIRECTION = {"poverty_rate": -1, "rent_burden_rate": -1, "median_income": +1, "population": 0}


def change(cur, cur_moe, prev, prev_moe) -> tuple[float, bool]:
    """Change between consecutive 5-year releases and whether it is
    statistically significant at 90% (overlapping-period formula)."""
    diff = cur - prev
    diff_moe = np.sqrt(1 - OVERLAP) * np.sqrt(cur_moe**2 + prev_moe**2)
    significant = bool(abs(diff) > diff_moe) if np.isfinite(diff_moe) else False
    return float(diff), significant


@dataclass
class Release:
    year: int
    label: str          # "2020–2024"
    published: str      # ISO date the files were posted


def release_info(year: int) -> Release:
    url = SF_URL.format(year=year, table="b01003")
    r = requests.head(url, headers={"User-Agent": USER_AGENT}, timeout=60)
    published = pd.to_datetime(r.headers.get("Last-Modified")).date().isoformat()
    return Release(year, f"{year - 4}–{year}", published)


def district_table(year: int, weights: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """One row per district (all chambers) plus ``state``, for one release."""
    data = load_year(year)
    published = published_metrics(data[~data.index.str.match(r"^\d")])
    bg = data[data.index.str.match(r"^\d{12}$")]
    built = crosswalked_metrics(bg, weights["ca"])
    out = pd.concat([published, built])
    if year != CURRENT:
        factor = CPI_U[CURRENT] / CPI_U[year]
        out["median_income"] *= factor
        out["median_income_moe"] *= factor
    return out


def validation(year: int, weights: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Crosswalk results for Senate and Assembly districts next to the
    published figures, to measure the crosswalk's error."""
    data = load_year(year)
    bg = data[data.index.str.match(r"^\d{12}$")]
    rows = []
    for key in ("sd", "ad"):
        built = crosswalked_metrics(bg, weights[key])
        official = published_metrics(data.loc[built.index.intersection(data.index)])
        for m in ("poverty_rate", "rent_burden_rate", "median_income", "population"):
            rows.append(
                pd.DataFrame(
                    {"chamber": key, "metric": m, "published": official[m], "crosswalk": built[m]}
                )
            )
    v = pd.concat(rows)
    v["diff"] = v["crosswalk"] - v["published"]
    v["rel_diff"] = v["diff"] / v["published"]
    return v


def build() -> dict:
    weights = {k: pd.read_parquet(BUILD / f"xwalk_bg_{k}.parquet") for k in ("sd", "ad", "ca")} \
        if all((BUILD / f"xwalk_bg_{k}.parquet").exists() for k in ("sd", "ad", "ca")) \
        else crosswalk.build_all()

    cur = district_table(CURRENT, weights)
    prev = district_table(PREVIOUS, weights)
    cur.to_parquet(BUILD / f"acs_{CURRENT}.parquet")
    prev.to_parquet(BUILD / f"acs_{PREVIOUS}.parquet")

    v = validation(CURRENT, weights)
    v.to_csv(BUILD / "crosswalk_validation.csv")
    summary = (
        v.assign(abs_diff=v["diff"].abs(), abs_rel=v["rel_diff"].abs())
        .groupby(["metric"])[["abs_diff", "abs_rel"]]
        .agg(["median", "max"])
    )

    releases = {"current": release_info(CURRENT), "previous": release_info(PREVIOUS)}
    out: dict = {
        "generated": date.today().isoformat(),
        "source": "U.S. Census Bureau, American Community Survey 5-year estimates",
        "release": {k: vars(r) for k, r in releases.items()},
        "inflation": {"index": "CPI-U (BLS CUUR0000SA0), annual average", "values": CPI_U},
        "state": {},
        "districts": {},
        # How closely the block-group crosswalk reproduces published Senate and
        # Assembly figures (absolute differences; rates as shares, income as a
        # share of the published value).
        "validation": {
            "districts": int(v.index.nunique()),
            "poverty_rate": {
                "median": _num(summary.loc["poverty_rate", ("abs_diff", "median")]),
                "max": _num(summary.loc["poverty_rate", ("abs_diff", "max")]),
            },
            "median_income": {
                "median": _num(summary.loc["median_income", ("abs_rel", "median")]),
                "max": _num(summary.loc["median_income", ("abs_rel", "max")]),
            },
        },
    }

    chamber_of = lambda key: key.split("-")[0]
    for key in cur.index:
        entry = {"method": cur.at[key, "method"]}
        for m in METRICS:
            value, moe = cur.at[key, m], cur.at[key, f"{m}_moe"]
            item = {"value": _num(value), "moe": _num(moe)}
            if key in prev.index and m != "population":
                p, pm = prev.at[key, m], prev.at[key, f"{m}_moe"]
                if np.isfinite(value) and np.isfinite(p):
                    diff, sig = change(value, moe, p, pm)
                    good = GOOD_DIRECTION[m]
                    item.update(
                        previous=_num(p),
                        change=_num(diff),
                        significant=sig,
                        status=("improving" if diff * good > 0 else "worsening") if sig and good else "no-clear-change",
                    )
            if key != "state" and m in ("median_income", "rent_burden_rate", "poverty_rate"):
                same = cur[cur.index.str.startswith(chamber_of(key) + "-")][m]
                item["rank"] = _num((same.drop(key) < value).mean())
            entry[m] = item
        if key == "state":
            out["state"] = entry
        else:
            out["districts"][key] = entry

    WEB_DATA.mkdir(parents=True, exist_ok=True)
    with open(WEB_DATA / "acs.json", "w") as f:
        json.dump(out, f, separators=(",", ":"))

    print(f"Wrote ACS metrics for {len(out['districts'])} districts to {WEB_DATA / 'acs.json'}")
    print("Crosswalk vs published (Senate and Assembly, median and max absolute difference):")
    print(summary.to_string())
    return out


def _num(x):
    if x is None or not np.isfinite(x):
        return None
    return round(float(x), 6)


if __name__ == "__main__":
    build()
