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
  - Each ZIP is intersected with each district to make `web/public/data/zips_{sd,ad,ca}.pmtiles` (one file per district type).
  - Slivers smaller than 0.25 km² that have no 2020 residents are dropped.
- **ZIP figures** (`web/public/data/zips.json`):
  - ACS 2020–2024 ZCTA rows from the same summary files as Phase 2. Poverty is shown only when its MOE is at most 10 points.
  - Zillow ZORI as published.
  - Unemployment estimated from EDD as for districts.
  - 311 by point-in-polygon.

## Home insurance non-renewals: CDI (Phase 5)

Verified 2026-12-16.

| Item | URL | Notes |
| --- | --- | --- |
| Residential policies by ZIP, 2020–2023 | https://www.insurance.ca.gov/01-consumers/200-wrr/upload/Residential-Insurance-Voluntary-Market-New-Renew-NonRenew-by-ZIP-2020-2023.xlsx | 297 KB Excel file, one sheet (`New Renew Nonrenew`). Columns `County`, `ZIP Code`, `Year`, `New`, `Renewed`, `Non-Renewed`. Released Jan 13, 2025; 2023 is the latest year published. Landing page: https://www.insurance.ca.gov/01-consumers/200-wrr/DataAnalysisOnWildfiresAndInsurance.cfm |
| Older file, 2015–2021 | https://www.insurance.ca.gov/01-consumers/200-wrr/upload/Residential-Property-Voluntary-Market-New-Renew-NonRenew-by-ZIP-2015-2021.xlsx | Not used: CDI changed what it counts in 2020, so its 2020–2021 figures don't match the newer file. It is the only one that splits insurer- from homeowner-initiated non-renewals. |

- **What's counted:** voluntary (admitted) market only, insurers writing $5M+ in premium (about 98% of the market). Homeowners forms HO-2/3/5/8, dwelling fire, landlord policies on 1–4 units, mobile homes. **Not** renters (HO-4), condos (HO-6), FAIR Plan or surplus lines. No small-count suppression.
- **Caveats shown on the site:** the count is every non-renewal, and CDI says 75–80% are started by the homeowner (a sale, a switch), so it moves with home sales. A move to the FAIR Plan shows up as fewer policies, not as non-renewals. One-year non-renewal moratoriums after declared wildfires (Ins. Code §675.1) can lower a ZIP's count for a year.
- **Not available:** no 2024 or 2025 ZIP data has been published (checked the CDI page, 2025–2026 press releases and data.ca.gov). The monthly job picks up a new file only when this URL is updated in `pipeline/districtpulse/insurance.py`.
- **Terms:** CDI's site policy treats content as public domain ("may be distributed or copied as permitted by law"); no CDI logos. Credit: "California Department of Insurance".
- **Method:** see `pipeline/districtpulse/insurance.py`. Rate = non-renewed / (renewed + non-renewed). ZIP counts go to districts by the share of each ZIP's 2020 residents in the district (the ZIP crosswalk). ZIPs that drop out of a year are treated as zero; PO-box and retired ZIPs have no residents and drop out (under 0.1% of non-renewals).

## Housing permits vs. state target: HCD (Phase 5)

Verified 2026-12-16.

| Item | URL | Notes |
| --- | --- | --- |
| 6th Cycle RHNA Progress Report | https://publish.data.ca.gov/dataset/ff082e96-72f7-4443-9747-8b8dadc15671/resource/1e80a9cf-724c-432d-8374-e9708a6a92dc/download/rhna_progress_6.csv | 48 KB, 539 rows (482 cities, 57 unincorporated county areas). Columns `Jurisdiction`, `Planning Period` ("10/15/2021 - 10/15/2029"), then `{VLI,LI,MOD,ABOVE MOD} UNITS`, `RHNA {…}`, `{…} %`. Dataset page: https://data.ca.gov/dataset/rhna-progress-report. Updated 2026-12-11, counting Annual Progress Reports through calendar 2025. |
| APR Table A2 (building activity) | https://data.ca.gov/dataset/housing-element-annual-progress-report-apr-data-by-jurisdiction-and-year | Not used yet (296 MB). It has permits by year and project; a permit counts only in the year it was issued (`YEAR(BP_ISSUE_DT1) == YEAR`). Would allow a by-year chart and a check for cities that haven't filed. |

- **Terms:** "Other (Public Domain)" for the progress report; the APR package is CC0. Credit: "California Department of Housing and Community Development".
- **Method:** see `pipeline/districtpulse/housing.py`. Pace = permitted / (RHNA × share of the planning period elapsed at Dec. 31 of the latest report year). Each Census block is in one jurisdiction (its incorporated city, else its county's unincorporated area); jurisdictions are split among districts by 2020 population. Planning periods that ended before the latest report year (17 rural jurisdictions, now in their 7th cycle) are left out.
- **Caveats:** permits, not homes finished; gross units (demolitions aren't netted); ADUs count fully (about a third of Los Angeles's permits). HCD counts whole calendar years, and for SCAG (planning period from Oct. 2021) 2021 permits aren't counted, so Los Angeles-area pace is slightly understated. A city that hasn't filed its latest report counts as fewer permits (in the coverage area, Azusa, Compton, Pomona and West Covina had no 2025 report as of December 2026). Income levels of non-deed-restricted homes are each city's own judgment.

## Legislators (Phase 6)

Checked 2026-12-16. Rebuilt daily by `districtpulse.legislators` (in the 311 job), so changes show up within a day.

| Data | Source | Format | Terms and notes |
| --- | --- | --- | --- |
| State senators | https://www.senate.ca.gov/senators | HTML roster: one `div.page-members__member` per senator with district, party, name, portrait, homepage, and Capitol and district offices | Official site. Reflects the session that began Dec. 7, 2026. |
| Assemblymembers | https://www.assembly.ca.gov/assemblymembers and each member's page, `/assemblymembers/{nn}` | HTML roster (`li.members-list__member`, name "Last, First") plus a page per member with offices and website | Official site. Shows AD 32 as vacant; see overrides below. |
| U.S. House members-elect (until they're sworn in Jan. 3, 2027) | California Secretary of State, certified Statement of Vote for Nov. 3, 2026: https://elections.cdn.sos.ca.gov/statewide-elections/2026-general/sov/43-us-rep.xlsx | XLSX, one block per district. Winners are copied into `config/house_members_elect.csv` with each returning member's bioguide ID | Certified results, public record. The SOS site states copyright but no data license; vote totals are facts. Two SOS files and the House Clerk's nominee list agree on all 52 winners. |
| U.S. House members (from Jan. 3, 2027) | https://unitedstates.github.io/congress-legislators/legislators-current.json | JSON, one record per member, `terms[-1]` holds state, district, party, website, office | CC0. The site switches to it automatically once 40 or more California members with terms starting Jan. 3, 2027 appear; until then, members-elect from the CSV. The theunitedstates.io copy is gone (410); use the github.io address. |

**Overrides.** `config/legislator_overrides.yaml` corrects what the official sites lag on. Today it has one entry: David Couch won AD 32 unopposed in November 2026, while the Assembly site still lists the seat vacant.

**Not yet available.** Committee assignments for 2027–28 haven't been announced. OpenStates' California data still shows the 2025–26 Legislature (its update is unmerged), so it isn't used.

## Portraits (Phase 6)

Portraits are linked from their source, not copied into this repository. A photo that doesn't load is dropped and the card shows initials.

| Who | Source | Terms |
| --- | --- | --- |
| State senators | senate.ca.gov portrait files | No stated license. California government works aren't automatically public domain. Linked from the official site, credited as "California State Senate". |
| Assemblymembers | assembly.ca.gov portrait files (the roster's `img src`) | The Assembly's terms say reuse of its content may need permission. The photos are linked from the Assembly's site, not copied into this repository; the project owner chose to keep showing them (2026-12-16). To stop, set `photo` to null in `parse_assembly_roster`. |
| U.S. House members | https://unitedstates.github.io/images/congress/225x275/{bioguide}.jpg, falling back to https://clerk.house.gov/images/members/{bioguide}.jpg | unitedstates/images: CC0 (GPO has told the project the photos are public domain). Clerk photos are federal works with no stated terms. New members-elect have no bioguide ID or official photo yet, so they show initials. |

## Address search (Phase 6)

| Service | URL | Terms and notes |
| --- | --- | --- |
| Census Geocoder | https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=…&benchmark=Public_AR_Current&format=json | Free, no key. Sends no CORS headers, so the site calls it from its own `/api/locate` route. Only the matched point is used: the geocoder knows the old U.S. House map, so districts are found by testing the point against our own boundaries (`web/data/lookup.json`, built by `districtpulse.lookup`). With no city, state or ZIP the geocoder finds nothing, so an address typed without a state is searched within California; when the same address exists in several cities, all of them are offered. |
| Place and ZIP search | `web/data/places.json`, built by `districtpulse.lookup` from the 2020 block crosswalk and TIGER/Line 2026 place names | Every California city, town and census-designated place, and every ZIP code area, with the districts covering it and each one's share of its 2020 residents. No outside service. |

## City pages (Phase 6)

| Data | Source | Notes |
| --- | --- | --- |
| City limits | U.S. Census Bureau TIGER/Line 2026 places, https://www2.census.gov/geo/tiger/TIGER2026/PLACE/tl_2026_06_place.zip | Public domain. Clipped to the shoreline used for counties, so San Francisco's limits don't take in open water or zoom the map out to the Farallon Islands. |
| Citywide figures | The same sources as district pages | Unemployment is EDD's own city estimate. Rent and insurance weight ZIP codes by the share of their people inside the city. Housing is the city's own report to HCD. Poverty and income come from block groups. |

## State budget projects (Phase 7)

Verified 2026-12-16.

| Data | Source | Format and terms |
| --- | --- | --- |
| Budget bill text | California Legislative Counsel bulk files, https://downloads.leginfo.legislature.ca.gov/pubinfo_{2017,2019,2021,2023,2025}.zip (one per two-year session, about 1 GB each) | ZIP of tab-separated tables plus one CAML XML file per bill version. The server accepts HTTP range requests, so `districtpulse.leginfo` reads only `BILL_VERSION_TBL.dat` and the chaptered bills titled "Budget Act of …" (seconds per session, cached in `data/raw/leginfo/`). The XML says "Copyright © Legislative Counsel Bureau"; the files are published for free public download with no stated reuse limits. The bill pages at leginfo.legislature.ca.gov sit behind a browser check, so they're only linked, not fetched. |
| Bill links | `https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id={session}{session+1}0{bill}` | Each project links to the last bill that restated its section or item. |

**Where projects are.** 2021–2023: Sections 19.56, 19.561–19.569, 19.57 and 19.58 of each Budget Act ("legislative priorities"); every lowest-level line is a project. 19.54 and 19.55 are large program packages and are left out. 2017–2020 and 2024–2026: provisions of budget items (for example Item 3790-101-0001, Provision 1). Item lines are kept when they name a city or county, or a specific non-state recipient, and dropped when they describe a statewide program, staff positions, a settlement or a reappropriation. 2020 and 2024 were deficit years with few projects.

**Amendments.** Later bills restate whole sections and items ("… is amended to read:"); the last chaptered restatement wins. Reversions made through separate items (NNNN-49x) are not subtracted, and amounts moved between recipients follow the restated text.

**Member attribution.** None is official. Legislative leaders collect members' requests privately, and the Legislature doesn't publish who asked for each project. CalMatters names requesters for some projects in its 2025 and 2026 articles, but publishes no dataset and its republishing terms cover whole articles, not data, so District Pulse doesn't use them.

## Places for projects (Phase 7)

| Data | Source | Terms |
| --- | --- | --- |
| Cities, towns, CDPs | `web/data/places.json` (see Address search) | |
| Counties | U.S. Census Bureau TIGER/Line 2026 counties, https://www2.census.gov/geo/tiger/TIGER2026/COUNTY/tl_2026_us_county.zip, with the block crosswalk | Public domain. |
| Los Angeles neighborhoods | County of Los Angeles eGIS, Cities and Communities (Statistical Areas), https://public.gis.lacounty.gov/public/rest/services/LACounty_Dynamic/Political_Boundaries/MapServer/23 (139 communities of the City of Los Angeles) | Free to use under the eGIS terms of use, https://egis-lacounty.hub.arcgis.com/pages/terms-of-use: "for informational purposes", no warranty. |
| San Francisco neighborhoods | DataSF, Analysis Neighborhoods, https://data.sf.gov/resource/j2bu-swwd.geojson (41 neighborhoods) | Open Data Commons Public Domain Dedication and License (PDDL). |

Each neighborhood is given the share of its 2020 residents in each district from the Census blocks inside it (`districtpulse.neighborhoods`). Names too generic to find in text ("Central", "Mission", "Marina") are skipped; names found in both cities, like Chinatown, count only when the bill also names the city.

## Federal Community Project Funding (Phase 7)

- **Enacted projects:** the Community Project Funding / Congressionally Directed Spending disclosure tables
  published with each appropriations law, as PDFs on the Senate Appropriations Committee's "Funded Projects"
  pages, `https://www.appropriations.senate.gov/wp-content/uploads/media/doc/<file>.pdf`. File names by fiscal
  year are in `config/federal_cpf.yaml`. Checked 2026-12-17.
  - FY2022 P.L. 117-103, FY2023 P.L. 117-328, FY2024 P.L. 118-42 and 118-47 (the "updated" tables, as printed
    in the Congressional Record, where both exist), FY2026 P.L. 119-37, 119-74, 119-75 and 119-86.
  - FY2025: no earmarks (P.L. 119-4 was a full-year continuing resolution).
  - FY2027: only Military Construction-VA (P.L. 119-163) is enacted; its one California House project is
    typed into `config/federal_cpf_manual.csv` from the House committee's table.
  - The FY2026 Homeland Security table (`fy26_hls_cds.pdf`) is a scanned image with no text layer; its 24
    California House rows were typed in by hand into `config/federal_cpf_manual.csv` (2026-12-17).
  - Format quirks: some pages are rotated, so tables come out transposed; FY2026 Military Construction is in
    thousands of dollars; Energy and Water tables list the budget request, the additional amount and the total,
    and the earmark is the additional amount.
  - Terms: U.S. government works, public domain.
- **Member requests (for addresses):** the House Appropriations Committee's consolidated request spreadsheets
  (.xlsx), FY2022 and FY2023 from democrats-appropriations.house.gov, FY2024 onward from appropriations.house.gov;
  URLs in `config/federal_cpf.yaml`. FY2022 and FY2024 onward give the recipient's address; FY2023's gives none.
  Public domain. Matched to enacted rows by member, recipient and project words, and amount.
- **Members:** unitedstates/congress-legislators, `legislators-current.json` and `legislators-historical.json`
  (CC0), to match last names in the tables to the California members serving on each law's enactment date.
- **Geocoding:** Census Geocoder batch endpoint
  (`https://geocoding.geo.census.gov/geocoder/locations/addressbatch`, benchmark Public_AR_Current), free, no key;
  results cached in `data/raw/cpf/geocoded.csv`. Points are placed in the TIGER 2026 district polygons.
- **Software note:** tables are read with PyMuPDF (AGPL-3.0). It runs only in the data pipeline and is not
  shipped with the site.

## Basemap

| Service | URL | Terms |
| --- | --- | --- |
| OpenFreeMap (Positron style) | https://tiles.openfreemap.org/styles/positron | Free, no API key or registration. Attribution to OpenFreeMap, OpenMapTiles and OpenStreetMap contributors is required, and MapLibre shows it. Map data © OpenStreetMap contributors (ODbL). |

If OpenFreeMap becomes unreliable, the fallback is a self-hosted Protomaps extract of California served from the site as PMTiles.

## Images

| Image | Source | Terms |
| --- | --- | --- |
| California state flag (`web/public/ca-flag.svg`, `web/app/icon.svg`) | Wikimedia Commons, [File:Flag_of_California.svg](https://commons.wikimedia.org/wiki/File:Flag_of_California.svg), downloaded 2026-12-16 (SHA-1 `c1b088f6…`) | Public domain. Original design by Donald Graeme Kelley (1911). The favicon copy adds a thin gray frame. |
