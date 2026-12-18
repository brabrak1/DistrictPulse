# District Pulse

An interactive map of California legislative districts. Search for a State Senate, Assembly or U.S. House district and see how it is doing.

Live at **https://districtpulse.vercel.app**. Vercel deploys every push to `main` (including the daily and monthly data updates); `vercel.json` points it at the Next.js app in `web/`.

v1 covers Los Angeles County, the nine Bay Area counties and Sacramento County. Every district that touches those counties is shown in full.

## Repository layout

```
config/      scope.yaml: in-scope counties and big cities
pipeline/    Python 3.12 data pipeline (uv, geopandas, DuckDB)
web/         Next.js site (App Router, TypeScript, MapLibre + PMTiles)
docs/        sources.md: every data source, URL, vintage and terms
```

## Run it locally

Requirements: Node 24+, [uv](https://docs.astral.sh/uv/), and [tippecanoe](https://github.com/felt/tippecanoe) (`brew install uv tippecanoe`).

```bash
# 1. Build boundaries (downloads Census files to data/raw, writes web/public/data)
cd pipeline
uv sync
uv run python -m districtpulse.boundaries   # district shapes
uv run python -m districtpulse.crosswalk    # 2020 blocks -> block group, ZIP and place weights (~1.4 GB download)
uv run python -m districtpulse.acs          # ACS poverty, income, rent burden (~400 MB download)
uv run python -m districtpulse.unemployment # EDD monthly unemployment by district
uv run python -m districtpulse.rents        # Zillow ZIP rents by district
uv run python -m districtpulse.zips         # ZIP code map layer and ZIP figures
uv run python -m districtpulse.requests311  # 311 requests, 5 cities (first run ~35 min; later runs fetch only changes)
uv run python -m districtpulse.insurance    # CDI home insurance non-renewals by district
uv run python -m districtpulse.housing      # HCD housing permits vs. state target by district
uv run python -m districtpulse.cities       # the six city pages: districts, citywide figures, outlines
uv run python -m districtpulse.lookup       # district shapes, places and ZIPs for search (web/data/)
uv run python -m districtpulse.legislators  # who represents each district, with portraits
uv run python -m districtpulse.insights     # written insights from config/insight_rules.json
uv run python -m districtpulse.neighborhoods # LA and SF neighborhoods, for placing projects
uv run python -m districtpulse.projects     # state budget projects and federal earmarks (web/data/projects.json)
uv run pytest

# 2. Run the site
cd ../web
npm install
npm run dev     # http://localhost:3000
npm test
```

The built data files in `web/public/data/` are committed, so the site runs without step 1.

## Automatic updates

Two GitHub Actions workflows keep the data current once the repo is on GitHub:

- `.github/workflows/data-311.yml`: daily, fetches new and changed 311 requests (status changes included) and commits `web/public/data/311.json`, then refreshes legislators and the written insights.
- `.github/workflows/data-monthly.yml`: on the 22nd, rebuilds EDD unemployment, Zillow rents, ACS and ZIP figures, insurance non-renewals, housing permits, the city pages, state and federal projects and the written insights, and commits any changes.

Both can also be run by hand from the Actions tab. An optional free Socrata app token (`SOCRATA_APP_TOKEN`, see `.env.example`) can be added as a repository secret. Once a year, when the Census Bureau publishes a new ACS 5-year release, bump `CURRENT` and `PREVIOUS` in `pipeline/districtpulse/acs.py`.

## Status

Built in phases; see the project spec.

- Phase 1 (scaffold, boundaries, map, district search, chamber toggle) is complete.
- Phase 2 (Census ACS baseline, population-weighted crosswalks, poverty and income stat boxes) is complete.
- Phase 3 (EDD unemployment and Zillow rents by district, monthly trend charts) is complete.
- Phase 4 (311 requests for Los Angeles, San Francisco, San Jose, Oakland and Sacramento; ZIP code map layer and area selection; click-a-number trend panel) is complete.
- Phase 5 (home insurance non-renewals from CDI, housing permits vs. state target from HCD, rule-based "What's happening" insights from `config/insight_rules.json`) is complete.
- Phase 6 (legislators with portraits on district and city pages, U.S. House members-elect until Jan. 3, 2027; search by district, city, legislator or address; pages for Los Angeles, San Francisco, San Jose, Oakland, Sacramento and Long Beach; meta descriptions and social preview images) is complete.
- Phase 7 (projects tab: state budget projects for Senate and Assembly districts from the Budget Acts of 2017 onward; federal Community Project Funding for U.S. House districts, fiscal years 2022 onward, with the member who requested each) is complete.
