# Data sources

Every source District Pulse uses, with its URL, format, vintage and terms.
Each entry was checked before its loader was written. Add a row when a phase adds a source.

## Boundaries (Phase 1)

Verified 2026-12-16 (HTTP 200, `application/zip`).

| Layer | URL | Format | Vintage | Notes |
| --- | --- | --- | --- | --- |
| State Senate (SLDU) | https://www2.census.gov/geo/tiger/TIGER2026/SLDU/tl_2026_06_sldu.zip | Shapefile (zip) | TIGER/Line 2026 | 2021 Citizens Redistricting Commission map. District number in `SLDUST`. |
| State Assembly (SLDL) | https://www2.census.gov/geo/tiger/TIGER2026/SLDL/tl_2026_06_sldl.zip | Shapefile (zip) | TIGER/Line 2026 | 2021 Commission map. District number in `SLDLST`. |
| U.S. House (CD120) | https://www2.census.gov/geo/tiger/TIGER2026/CD/tl_2026_06_cd120.zip | Shapefile (zip) | TIGER/Line 2026, 120th Congress | The Proposition 50 (AB 604) map used in the 2026 elections. District number in `CD120FP`. Census regenerated these files on 2026-11-10; re-download if you have an older copy. |
| Counties | https://www2.census.gov/geo/tiger/TIGER2026/COUNTY/tl_2026_us_county.zip | Shapefile (zip, national) | TIGER/Line 2026 | Filtered to `STATEFP = 06`. |
| State shoreline | https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_state_500k.zip | Shapefile (zip, national) | Cartographic Boundary 2025, 1:500,000 | Used only to trim district and county shapes to land. GENZ2026 is not published yet. |

**Terms:** U.S. Census Bureau products are U.S. government works in the public domain. No license is required; we credit the Census Bureau on the map and in the footer.

### Why TIGER 2026 for U.S. House

California voters approved Proposition 50 on November 4, 2025. It replaced the 2021 Commission congressional map with a legislature-drawn map (AB 604, Ch. 96, Stats. 2025) for the 2026 through 2030 elections. Courts declined to block it: a three-judge panel denied a preliminary injunction on January 14, 2026, and the U.S. Supreme Court denied an emergency injunction on February 4, 2026. The November 3, 2026 election used the new districts, and members take office on January 3, 2027. The Census Bureau's `cd120` file is this map.

The legislature's own copy of the same map: https://selc.senate.ca.gov/system/files/2025-08/ab604.zip (Senate Elections Committee). Prop 50 changed only congressional lines; Senate and Assembly districts are still the 2021 Commission maps.

### Processing

`pipeline/districtpulse/boundaries.py`:

1. Trims every layer to the California shoreline.
2. Keeps each district with at least 1 km² of land in an in-scope county (`config/scope.yaml`), and keeps it whole.
3. Records each district's counties with land-area shares, and the most-overlapping district in each other chamber.
4. Writes `web/public/data/boundaries.pmtiles` (tippecanoe, zoom 2 to 12) and `web/public/data/districts.json`.

## Census ACS: poverty, income, rent burden, population (Phase 2)

Verified 2026-12-16. Downloaded in bulk from the table-based summary files. **No API key is needed.** The Census Data API (api.census.gov) now redirects requests without a key to a "missing key" page, so the pipeline doesn't use it.

| Item | URL pattern | Notes |
| --- | --- | --- |
| ACS 5-year detailed tables | `https://www2.census.gov/programs-surveys/acs/summary_file/{year}/table-based-SF/data/5YRData/acsdt5y{year}-{table}.dat` | Pipe-delimited national files with estimates and margins of error, one file per table. We keep California rows: the state, Senate (`610U…`) and Assembly (`620L…`) districts, and block groups (`1500000US06…`). |
| Releases used | 2024 (2020–2024, files dated 2026-01-29) and 2023 (2019–2023) | The 2025 (2021–2025) folder returns HTTP 401: not public yet. When it opens, bump `CURRENT` and `PREVIOUS` in `pipeline/districtpulse/acs.py`. |
| Tables | B01003 (population), C17002 (ratio of income to poverty level), B19013 (median household income), B19001 (household income brackets), B25070 (rent as a share of income) | |
| 2020 Census blocks | https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_06_tabblock20.zip | 382 MB. Block population (`POP20`), housing units and internal points, used for crosswalk weights. |
| CPI-U annual averages | BLS API, series `CUUR0000SA0` (https://api.bls.gov/publicAPI/v1/timeseries/data/) | 2023 = 304.702, 2024 = 313.689. Used to put 2019–2023 incomes in 2024 dollars. Stored as constants in `acs.py`. |

**Terms:** Census and BLS data are U.S. government works in the public domain.

**Method:**
- Senate and Assembly districts use the published district estimates.
- U.S. House districts (the Prop 50 map, which Census doesn't publish ACS figures for) are built from block groups with population weights (`pipeline/districtpulse/crosswalk.py`). Medians are interpolated from income brackets.
- The crosswalk is validated against the published Senate and Assembly figures on every run. The results are in `acs.json` → `validation`, and a test fails if the error grows.
- A change counts as improving or worsening only if it exceeds its 90% margin of error. For the overlapping 5-year periods, the margin of error of a difference is `sqrt(1 - 4/5) * sqrt(MOE1² + MOE2²)`.

## Basemap

| Service | URL | Terms |
| --- | --- | --- |
| OpenFreeMap (Positron style) | https://tiles.openfreemap.org/styles/positron | Free, no API key or registration. Attribution to OpenFreeMap, OpenMapTiles and OpenStreetMap contributors is required, and MapLibre shows it. Map data © OpenStreetMap contributors (ODbL). |

If OpenFreeMap becomes unreliable, the fallback is a self-hosted Protomaps extract of California served from the site as PMTiles.

## Images

| Image | Source | Terms |
| --- | --- | --- |
| California state flag (`web/public/ca-flag.svg`, `web/app/icon.svg`) | Wikimedia Commons, [File:Flag_of_California.svg](https://commons.wikimedia.org/wiki/File:Flag_of_California.svg), downloaded 2026-12-16 (SHA-1 `c1b088f6…`) | Public domain. Original design by Donald Graeme Kelley (1911). The favicon copy adds a thin gray frame. |
