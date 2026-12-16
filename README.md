# District Pulse

An interactive map of California legislative districts. Search for a State Senate, Assembly or U.S. House district and see how it is doing.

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
uv run pytest

# 2. Run the site
cd ../web
npm install
npm run dev     # http://localhost:3000
npm test
```

The built boundary files in `web/public/data/` are committed, so the site runs without step 1.

## Status

Built in phases; see the project spec.

- Phase 1 (scaffold, boundaries, map, district search, chamber toggle) is complete.
- Phase 2 (Census ACS baseline, population-weighted crosswalks, poverty and income stat boxes) is complete.
- Phase 3 (EDD unemployment and Zillow rents by district, monthly trend charts) is complete.
