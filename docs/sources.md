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

## Unemployment: EDD LAUS (Phase 3)

Verified 2026-12-16.

| Item | URL | Notes |
| --- | --- | --- |
| Dataset metadata | https://data.ca.gov/api/3/action/package_show?id=local-area-unemployment-statistics-laus | The pipeline reads the current CSV URL from here, because the file name carries a release date. The download redirects to a signed URL that expires after 60 seconds, so it's followed, never stored. |
| Monthly CSV | `laborforceandunemployment_monthly_YYYYMMDD.csv` (about 25 MB) | Labor force, employment, unemployment and rate for the state (1976–), counties (1990–) and about 934 sub-county places (2010–). Places are not seasonally adjusted only and rounded to the nearest 100. The latest month is "Preliminary". |
| Census place names | https://www2.census.gov/geo/docs/reference/codes2020/place/st06_ca_place2020.txt | EDD lists places by name only. Names are matched to Census place codes (hyphens and a few aliases handled). 13 small places with ambiguous or retired names stay unmatched; their counts remain in the county remainder, so no one is dropped. |

- **Terms:** CC BY (data.ca.gov). Credit: California Employment Development Department.
- **Method:** see `pipeline/districtpulse/unemployment.py`.
  - Places are split among districts by 2020 block population.
  - Each county's remainder (county minus its listed places) is spread over the county's other blocks.
  - Labor force is conserved: every chamber adds up to the state total, and a test checks this.
- **Caveats:**
  - EDD estimates places with the Census share method: county monthly figures times each place's ACS share. A district's monthly movement therefore follows its counties.
  - October 2025 has no estimates because the federal shutdown stopped the national household survey that month. When the latest month has no year-earlier figure, the change uses the latest month that does.
- **Update cadence:** monthly, around the third week of the month, for the month before last.

## Rent: Zillow ZORI (Phase 3)

Verified 2026-12-16.

| Item | URL | Notes |
| --- | --- | --- |
| ZIP-level ZORI | https://files.zillowstatic.com/research/public_csvs/zori/Zip_zori_uc_sfrcondomfr_sm_month.csv | About 10 MB. Wide CSV with one column per month from 2015-01. Covers 933 California ZIPs (only those with enough listings). "All Homes Plus Multifamily", smoothed. There is no state-level ZORI CSV, so the California figure is aggregated from ZIPs the same way as districts. |
| Renter households | ACS 5-year table B25003 (block groups), same summary-file pattern as Phase 2 | Used as weights. |
| ZIP ↔ block | https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_tabblock20_natl.txt | 1 GB national file, streamed and filtered to California blocks. ZIPs are matched to ZCTAs by code. |
| Place ↔ block | https://www2.census.gov/geo/docs/maps-data/data/baf2020/BlockAssign_ST06_CA.zip | 2020 block assignment file (`INCPLACE_CDP`). |

- **Terms:** Zillow's Terms of Use, section C ("Use of Content"), allow displaying aggregate data and derived works such as graphs when Zillow is cited on every page that shows the data. The required wording is "Data Provided by Zillow Group". No Zillow logos, and no implied relationship.
  - **Caveat:** that clause is written about Zillow's local-info pages. The Research data page itself states no separate terms. Applying the clause to the research CSVs is a reasonable reading, but it is not explicit. **Ask Zillow Research before a wide public launch.**
- **Method:** see `pipeline/districtpulse/rents.py`.
  - Each ZIP is weighted by renter households inside the district.
  - The rent is shown only when ZIPs with data hold at least 50% of the district's renters.
  - The series is chain-linked month to month over matched ZIPs and anchored to the latest month.

## 311 service requests (Phase 4)

Verified 2026-12-16. Pipeline: `pipeline/districtpulse/requests311.py`. Category mapping: `config/311_categories.yaml`. Every raw type seen, and what it mapped to: `docs/311_category_map.csv`.

| City | Source | Fields used | Update | Terms |
| --- | --- | --- | --- | --- |
| Los Angeles | data.lacity.org, "MyLA311 Cases 2026" (`2cy6-i7zn`) and "MyLA311 Cases March 2025 to December 2025" (`73a2-6ar5`) | `casenumber`, `createddate`, `closeddate`, `systemmodstamp`, `status`, `type`, `geolocation__latitude__s/longitude__s` | about every 20 minutes | CC0. Credit: City of Los Angeles (MyLA311) |
| San Francisco | data.sf.gov (formerly data.sfgov.org), "311 Cases" (`vw6y-z8j6`) | `service_request_id`, `requested_datetime`, `closed_date`, `updated_datetime`, `status_description`, `status_notes`, `service_name`, `service_subtype`, `lat`, `long`, `source` | nightly | PDDL. Credit: San Francisco 311 |
| San Jose | data.sanjoseca.gov, "311 Service Request Data", one resource per year (CKAN `datastore_search`) | `Incident_ID`, `Date Created`, `Date Last Updated`, `Status`, `Service Type`, `Category`, `Latitude`, `Longitude` | daily | CC0 |
| Oakland | data.oaklandca.gov, "OAK 311" (`quth-gb8e`) | `requestid`, `datetimeinit`, `datetimeclosed`, `status`, `reqcategory`, `description`, `srx`, `sry` | weekly since Sept. 2026, about 2 weeks behind | Public domain. Credit: City of Oakland |
| Sacramento | ArcGIS FeatureServer `SalesForce311_View/FeatureServer/0` (services5.arcgis.com) | `ReferenceNumber`, `DateCreated`, `DateClosed`, `DateUpdated`, `PublicStatus`, `CategoryLevel1/2`, geometry (`outSR=4326`) | real time | **No license stated.** The portal disclaimer says data is provided as is. Credited to the City of Sacramento. Confirm reuse with sacgis@cityofsacramento.org before a wide launch. |

- **Daily updates:** after the first full download (about 18 months of history), each run fetches only changed rows and upserts them by id, so status changes are captured.
  - LA, SF and Oakland use Socrata's `:updated_at`.
  - Sacramento uses `DateUpdated`.
  - San Jose can't filter by date on the server, so its current year is re-downloaded in full. Its earlier years are frozen after year end.
  - The schedule is `.github/workflows/data-311.yml`, which runs once the repo is on GitHub. EDD, Zillow, ACS and ZIP figures refresh monthly via `.github/workflows/data-monthly.yml`.
  - A free Socrata app token (`SOCRATA_APP_TOKEN`) is optional.
- **Excluded:**
  - LA: Information-Only, Feedback, Program Research, Service Not Complete (follow-ups), cancelled, duplicates.
  - SF: test records, duplicates (`status_notes` starting `case_is_a_duplicate`), feedback and information types.
  - Sacramento: Information, Non City, Review, Escalation, Web Form, Utility Billing and customer-service queues.
  - Oakland: cancelled.
- **Quirks handled:**
  - SF `closed_date` runs an hour past `updated_datetime` on about half of daylight-time closures; the last update is used instead.
  - LA "Reported" encampment cases carry a closed date while open, so status decides whether a request is closed.
  - San Jose has no closed date, so the last update of a closed request is used.
  - San Jose publishes no location for about half of its requests (mostly bulky pickups and bins). Those requests can't be placed and are left out.
- **Response time:**
  - Requests closed within an hour of opening are left out. They were closed on intake: referred, duplicate, or no action.
  - In the 90 days to Dec. 16, 2026, that was 45% of San Jose's closed requests, 19% of San Francisco's, 14% of Sacramento's, 7% of LA's and 1% of Oakland's.
  - Leaving them out moved citywide medians from 0.6 to 2.0 days in San Jose (located requests only), 0.5 to 0.8 in San Francisco, and 2.9 to 4.9 in Sacramento.
- **San Jose coverage:**
  - Bulky item pickups have no location at all (0 of 135,000), and about half of garbage and recycling requests lack one. These are among the city's largest and slowest request types (bulky pickup median 12.7 days).
  - San Jose district and citywide figures therefore leave them out, and the site says so wherever San Jose figures appear.
- **Placement:**
  - Each request's point is matched to the district it falls in (point-in-polygon, unclipped TIGER 2026 districts) and its 2020 ZCTA.
  - Only points inside the city (TIGER 2025 places, `tl_2025_06_place.zip`, with 100 m of slack) count.

## ZIP code areas (Phase 4)

- **Boundaries:** https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip (66 MB, public domain).
  - Each ZIP is intersected with each district to make `web/public/data/zips.pmtiles`.
  - Slivers smaller than 0.25 km² that have no 2020 residents are dropped.
- **ZIP figures** (`web/public/data/zips.json`):
  - ACS 2020–2024 ZCTA rows from the same summary files as Phase 2. Poverty is shown only when its MOE is at most 10 points.
  - Zillow ZORI as published.
  - Unemployment estimated from EDD as for districts.
  - 311 by point-in-polygon.

## Basemap

| Service | URL | Terms |
| --- | --- | --- |
| OpenFreeMap (Positron style) | https://tiles.openfreemap.org/styles/positron | Free, no API key or registration. Attribution to OpenFreeMap, OpenMapTiles and OpenStreetMap contributors is required, and MapLibre shows it. Map data © OpenStreetMap contributors (ODbL). |

If OpenFreeMap becomes unreliable, the fallback is a self-hosted Protomaps extract of California served from the site as PMTiles.

## Images

| Image | Source | Terms |
| --- | --- | --- |
| California state flag (`web/public/ca-flag.svg`, `web/app/icon.svg`) | Wikimedia Commons, [File:Flag_of_California.svg](https://commons.wikimedia.org/wiki/File:Flag_of_California.svg), downloaded 2026-12-16 (SHA-1 `c1b088f6…`) | Public domain. Original design by Donald Graeme Kelley (1911). The favicon copy adds a thin gray frame. |
