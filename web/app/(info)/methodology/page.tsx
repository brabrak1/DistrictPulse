import type { Metadata } from "next";
import { acs } from "@/lib/acs";
import { districtIndex } from "@/lib/districts";
import { formatDate } from "@/lib/format";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Methodology and sources",
  description:
    "How District Pulse draws district boundaries and where its data comes from.",
};

const v = acs.validation;
const pts = (x: number) => (x * 100).toFixed(2);
const share = (x: number) => `${(x * 100).toFixed(1)}%`;

export default function Methodology() {
  return (
    <article className={`card ${styles.article}`}>
      <h1 className="page-title">Methodology and sources</h1>

      <section>
        <h2 className="section-heading">Coverage</h2>
        <p>
          District Pulse starts with Los Angeles County, the nine Bay Area
          counties (Alameda, Contra Costa, Marin, Napa, San Francisco, San
          Mateo, Santa Clara, Solano and Sonoma) and Sacramento County. Every
          State Senate, Assembly and U.S. House district that touches one of
          these counties gets data first and is shown in full, with a note
          naming any other counties it covers. Every other district in
          California can be opened too. It shows the figures available statewide
          (unemployment, rent, poverty and income), and says &ldquo;No data
          yet&rdquo; for local data such as 311 requests until coverage expands.
        </p>
      </section>

      <section>
        <h2 className="section-heading">Boundaries</h2>
        <p>
          District lines come from the Census Bureau&apos;s TIGER/Line files,
          which are built from census blocks and match the official maps
          exactly. On the map, lines are trimmed to California&apos;s shoreline
          so districts don&apos;t extend into the ocean or the bay.
        </p>
        <p>
          A district counts as touching a county if at least 1 square kilometer
          of its land lies in that county. The county shares shown on district
          pages are shares of land area. Later versions will add shares of
          population.
        </p>
        <p>
          &ldquo;Overlapping districts&rdquo; lists, for each other chamber, the
          district that shares the most land with the one you are viewing.
        </p>
      </section>

      <section id="district-estimates">
        <h2 className="section-heading">Unemployment and rent</h2>
        <p>
          Neither number is published for legislative districts, so District
          Pulse estimates them from smaller areas, using where people lived in
          the 2020 Census to split each area among the districts it overlaps.
        </p>
        <p>
          <strong>Unemployment</strong> comes from the California Employment
          Development Department&apos;s monthly Local Area Unemployment
          Statistics, which cover each county and about 930 cities and Census
          places. Each city&apos;s labor force and unemployed residents are
          split among districts by population. The rest of each county
          (unincorporated areas and places EDD doesn&apos;t list) is spread over
          the county&apos;s remaining population. The rate is unemployed
          residents divided by the labor force. EDD estimates cities from their
          county&apos;s monthly figures, so a district&apos;s ups and downs
          mostly follow its counties. The figures aren&apos;t seasonally
          adjusted, so a change compares the same month a year earlier, and
          moves under 0.2 points are shown as little change. EDD has no figures
          for October 2025: the federal government shutdown stopped the national
          survey they rely on that month.
        </p>
        <p>
          <strong>Rent</strong> is Zillow&apos;s Observed Rent Index for ZIP
          codes: a typical asking rent for all home types, including apartment
          buildings, smoothed month to month. Each ZIP is weighted by its renter
          households inside the district (from the Census Bureau&apos;s American
          Community Survey). Zillow covers only ZIP codes with enough listings,
          so a district&apos;s rent is shown only when ZIPs with data hold at
          least half of its renter households; the stat box says when coverage
          is partial. Trends are chained month to month over the same ZIP codes,
          so a ZIP joining Zillow&apos;s data doesn&apos;t cause a jump. Rising
          rent is shown as worsening and falling rent as improving; changes
          under 1% a year are shown as little change. Data Provided by Zillow
          Group.
        </p>
        <p>
          <strong>Comparisons:</strong> both are ranked against every other
          district of the same type statewide, and shown next to the California
          figure.
        </p>
      </section>

      <section id="requests-311">
        <h2 className="section-heading">311 requests</h2>
        <p>
          311 data comes from the open data portals of Los Angeles, San
          Francisco, San Jose, Oakland and Sacramento, refreshed daily. Each
          request is placed on the map by its location, so figures cover only
          the parts of a district inside those cities; the stat box says how
          much of the district that is. Requests without a map location are left
          out (San Jose doesn&apos;t publish locations for about half of its
          requests, including every bulky item pickup and about half of garbage
          and recycling requests, so San Jose figures leave those out).
        </p>
        <p>
          Each city names its request types differently, so District Pulse maps
          them to a shared list (bulky item pickup, illegal dumping, graffiti,
          encampments, potholes and so on). Calls that aren&apos;t requests for
          service, such as information-only calls and internal follow-ups, are
          left out, as are test records, duplicates and cancelled requests.
        </p>
        <p>
          <strong>Response time</strong> is the median number of days from
          opening to closing, for requests closed in the last 90 days. Requests
          closed within an hour of opening are left out: those were closed on
          intake (referred elsewhere, duplicates, or no action needed) and say
          nothing about how long work takes. It&apos;s compared with the same
          figure for the whole city. The change compares the same 90 days a year
          earlier; for that comparison both periods leave out requests that took
          more than 180 days, because the downloaded history doesn&apos;t reach
          far enough back to see all of them last year. Lower is shown as
          improving; changes under 10% (or half a day) are shown as little
          change. San Jose doesn&apos;t publish a closing date, so a closed
          request&apos;s last update is used.
        </p>
        <p>
          <strong>Top requests</strong> count the last 14 days, compared with
          the 14 days before. The 14 days end on each city&apos;s latest day of
          data: Oakland now publishes weekly and runs about two weeks behind the
          others.
        </p>
      </section>

      <section id="zip-codes">
        <h2 className="section-heading">ZIP codes on the map</h2>
        <p>
          Picking a number shades the district&apos;s ZIP codes by it, on a
          four-step scale where each step holds a quarter of all California ZIP
          codes, so a color means the same thing in every district. ZIP code
          figures are for the whole ZIP code, including any part outside the
          district: Zillow rent as published; Census poverty and income as
          published for ZIP Code Tabulation Areas (shown only when the margin of
          error is reasonable); unemployment estimated the same way as for
          districts. ZIP codes are the Census Bureau&apos;s ZIP Code Tabulation
          Areas, which match postal ZIP codes for nearly every home.
        </p>
      </section>

      <section id="insurance">
        <h2 className="section-heading">Home insurance non-renewals</h2>
        <p>
          The California Department of Insurance publishes, for each ZIP code
          and year, how many home insurance policies were renewed and how many
          weren&apos;t. District Pulse shows the non-renewal rate: policies not
          renewed as a share of all policies up for renewal (renewed plus not
          renewed), so districts of any size can be compared. ZIP code counts go
          to districts by the share of each ZIP code&apos;s residents living in
          the district.
        </p>
        <p>
          Three limits matter. The counts include every policy not renewed, and
          the department says most non-renewals are started by homeowners (after
          a sale or a switch to another insurer), not by insurers. They cover
          the regular market only: California FAIR Plan policies aren&apos;t
          included, so people moving to the FAIR Plan show up as fewer policies,
          not as non-renewals. And the latest year published is 2023; the
          department changed how it counts in 2020, so earlier years aren&apos;t
          shown.
        </p>
      </section>

      <section id="insights">
        <h2 className="section-heading">
          What&apos;s happening: how the sentences are chosen
        </h2>
        <p>
          The short sentences at the top of each district page are picked by
          fixed rules, not written by hand or by AI. Every time the data
          updates, each rule is checked against the district&apos;s numbers; a
          rule that matches adds its sentence with the numbers filled in. A page
          shows at most five, largest changes first, plus what people call 311
          about. The rules:
        </p>
        <ul>
          <li>
            <strong>Unemployment high and rising:</strong> at least 1 point
            above the state and up over the year.
          </li>
          <li>
            <strong>Job growth:</strong> unemployment down at least half a point
            over the year.
          </li>
          <li>
            <strong>Rent spike:</strong> typical rent up 5% or more over the
            year.
          </li>
          <li>
            <strong>Slow city response:</strong> a kind of 311 request takes at
            least 1.5 times as long to close in the district as across its city
            (and at least 2 days), with at least 25 closed requests in 90 days.
          </li>
          <li>
            <strong>311 spike:</strong> a kind of request up 50% or more in the
            last 14 days compared with the 14 days before, with at least 25
            requests.
          </li>
          <li>
            <strong>Insurance pullback:</strong> the non-renewal rate up 20% or
            more over three years.
          </li>
          <li>
            <strong>Housing behind target:</strong> cities in the district have
            permitted less than half the homes needed to stay on pace for their
            state housing goal.
          </li>
          <li>
            <strong>What people call about:</strong> always shown where
            there&apos;s 311 data.
          </li>
        </ul>
        <p>
          The rules are kept in one file in the project (
          <code>config/insight_rules.json</code>), so they can be changed
          without changing the site.
        </p>
      </section>

      <section id="legislators">
        <h2 className="section-heading">Legislators</h2>
        <p>
          State senators and Assemblymembers come from the Senate&apos;s and
          Assembly&apos;s own websites, checked every day. Until the new U.S.
          House members are sworn in on Jan. 3, 2027, House districts show the
          winners of the November 2026 election under the new map, from the
          Secretary of State&apos;s certified results, marked
          &ldquo;elect&rdquo;. After that, members come from the
          congress-legislators project. Portraits are shown from their official
          sources; members without one, including new House members who
          don&apos;t have an official photo yet, show initials.
        </p>
      </section>

      <section id="search">
        <h2 className="section-heading">Address search</h2>
        <p>
          An address is matched by the U.S. Census Geocoder, which returns a
          point. District Pulse then checks which district boundaries contain
          that point. It doesn&apos;t use the geocoder&apos;s own district
          answers, which follow the old U.S. House map. An address right on a
          district line can land on either side.
        </p>
      </section>

      <section id="cities">
        <h2 className="section-heading">City pages</h2>
        <p>
          City pages list every district holding at least half a percent of the
          city&apos;s 2020 Census population, with two shares: how much of the
          city is in each district, and how much of each district is in the
          city. Citywide figures use the same sources as district pages.
          Unemployment is EDD&apos;s own city estimate. Rent and home insurance
          weight each ZIP code by the share of its people living inside the
          city. Housing permits are the city&apos;s own report to the state.
          Poverty and income are estimated from the Census block groups in the
          city. Long Beach doesn&apos;t publish 311 requests in a form District
          Pulse can use, so its page has no 311 figures.
        </p>
      </section>

      <section id="projects">
        <h2 className="section-heading">State projects</h2>
        <p>
          State projects come from the text of the Budget Acts of 2017 through
          2026 and the later budget bills that amended them, read from the
          Legislature&apos;s official bill files. Projects appear in two ways:
          the &ldquo;legislative priorities&rdquo; sections added in 2021 to
          2023 (Sections 19.56 to 19.58), where every line is a project, and
          lines inside budget items such as &ldquo;$3,000,000 to the City of
          Perris for renovations at Patriot Park.&rdquo; Item lines are kept
          only when they name a city, county or a specific organization, not a
          state agency or statewide program. Each section or item is read from
          the last bill that restated it, so amounts are as last amended.
          Money a later budget took back through a separate reversion item is
          not subtracted.
        </p>
        <p>
          Bills rarely give an address. District Pulse looks for the place a
          line names: &ldquo;City of&rdquo; or &ldquo;County of&rdquo; a place,
          a neighborhood of Los Angeles or San Francisco, or a California city
          named elsewhere in the line (such as &ldquo;Visit Sacramento&rdquo;).
          A project then appears in every district holding part of that place,
          with the share of the place&apos;s 2020 residents who live in the
          district. A district&apos;s page lists projects in places at least
          90% inside it first; projects in cities and counties it shares come
          after. Projects that name no place are listed together on one page.
          This matching is automatic and can be wrong; the bill link on every
          project shows the original words.
        </p>
        <p>
          No official source records which legislator asked for each state
          project, so none is credited.
        </p>
      </section>

      <section id="federal-projects">
        <h2 className="section-heading">Federal projects</h2>
        <p>
          Federal projects are Community Project Funding, the House&apos;s name
          for earmarks: money in an appropriations law for a specific local
          project at a member&apos;s request. Each law comes with disclosure
          tables naming every project, its amount and the House and Senate
          members who requested it. District Pulse reads those tables for
          fiscal years 2022 onward, keeps California projects with at least
          one California House requester, and names each member with the
          district they held when the law passed. Fiscal year 2025 had no
          earmarks, because that year ran on a full-year continuing
          resolution. For fiscal year 2027, only the Military Construction and
          Veterans Affairs law has passed so far. Amounts are what the law
          provided, not what was requested; for energy and water projects it
          is the amount Congress added.
        </p>
        <p>
          Members were elected under the 2011 and 2021 maps, so a
          member&apos;s old district number says little about where a project
          is under today&apos;s map. District Pulse places each project by
          where it is instead: the recipient&apos;s street address from the
          member&apos;s request, found with the Census Geocoder, or failing
          that a city or county named in the project, the same way as state
          projects. A project at an address appears in the one district that
          contains it. A House district&apos;s page also lists other projects
          its current member requested that now lie elsewhere. This matching is
          automatic and can be wrong; every project links to its disclosure
          table.
        </p>
        <p>
          The fiscal year 2026 Homeland Security table is a scanned image with
          no text, so its California rows were typed in by hand from the
          table.
        </p>
      </section>

      <section id="census">
        <h2 className="section-heading">Census figures: poverty and income</h2>
        <p>
          Poverty and median household income come from the Census Bureau&apos;s
          American Community Survey (ACS) 5-year estimates, currently{" "}
          {acs.release.current.label}. The poverty rate is the share of people
          whose family income is below the federal poverty line, among people
          whose poverty status can be determined.
        </p>
        <p>
          <strong>Senate and Assembly districts</strong> use the Census
          Bureau&apos;s own published figures for each district.
        </p>
        <p>
          <strong>U.S. House districts</strong> use the 2026 map adopted by
          Proposition 50. The Census Bureau doesn&apos;t publish ACS figures for
          those districts yet, so District Pulse builds them from block groups
          (areas of roughly 600 to 3,000 people). Each block group is split
          among districts in proportion to the 2020 Census population of its
          blocks inside each one. Counts are added up and rates recalculated;
          the median income is interpolated from the number of households in
          each income bracket.
        </p>
        <p>
          To check this method, District Pulse runs it for the {v.districts}{" "}
          Senate and Assembly districts and compares the results with the Census
          Bureau&apos;s published figures. The typical difference is{" "}
          {pts(v.poverty_rate.median)} percentage points for the poverty rate
          (at most {pts(v.poverty_rate.max)}) and{" "}
          {share(v.median_income.median)} for median income (at most{" "}
          {share(v.median_income.max)}).
        </p>
        <p>
          <strong>Changes</strong> compare with the previous release (
          {acs.release.previous.label}). Because the two releases share four of
          their five years, a change is shown as improving or worsening only
          when it is larger than its margin of error at 90% confidence, using
          the Census Bureau&apos;s formula for overlapping periods. Smaller
          changes are shown in gray as within the margin of error. Earlier
          incomes are adjusted for inflation with the Consumer Price Index
          (CPI-U).
        </p>
        <p>
          <strong>Comparisons:</strong> poverty is compared with the California
          rate; income is ranked against every other district of the same type
          statewide.
        </p>
      </section>

      <section id="sources">
        <h2 className="section-heading">Sources</h2>
        <ul>
          <li>
            State Senate and Assembly districts: U.S. Census Bureau, TIGER/Line
            Shapefiles 2026 (2021 California Citizens Redistricting Commission
            maps).
          </li>
          <li>
            U.S. House districts: U.S. Census Bureau, TIGER/Line Shapefiles
            2026, 120th Congress (the map adopted by Proposition 50 in November
            2025 and first used in the 2026 elections).
          </li>
          <li>Counties: U.S. Census Bureau, TIGER/Line Shapefiles 2026.</li>
          <li>
            Poverty, income and population: U.S. Census Bureau, American
            Community Survey 5-year estimates, {acs.release.current.label} and{" "}
            {acs.release.previous.label}, table-based summary files (tables
            C17002, B19013, B19001, B01003).
          </li>
          <li>
            Block populations: U.S. Census Bureau, 2020 Census, TIGER/Line 2020
            tabulation blocks.
          </li>
          <li>
            Inflation: U.S. Bureau of Labor Statistics, CPI-U annual averages.
          </li>
          <li>
            Unemployment: California Employment Development Department, Local
            Area Unemployment Statistics, monthly, not seasonally adjusted (via
            data.ca.gov, CC BY).
          </li>
          <li>
            Rent: Zillow Observed Rent Index (ZORI), ZIP codes, all homes plus
            multifamily, smoothed. Data Provided by Zillow Group.
          </li>
          <li>
            311 requests: City of Los Angeles (MyLA311, CC0), San Francisco 311
            (PDDL), City of San Jose (CC0), City of Oakland (public domain) and
            City of Sacramento open data portals.
          </li>
          <li>
            ZIP code boundaries: U.S. Census Bureau, 2020 ZIP Code Tabulation
            Areas (cartographic boundary file).
          </li>
          <li>
            ZIP codes and places: U.S. Census Bureau, 2020 ZCTA-to-block
            relationship file and 2020 block assignment files.
          </li>
          <li>
            State shoreline: U.S. Census Bureau, Cartographic Boundary Files
            2025 (1:500,000).
          </li>
          <li>
            Basemap: OpenFreeMap, using OpenStreetMap data (© OpenStreetMap
            contributors).
          </li>
        </ul>
        <p className="small secondary">
          Boundaries processed {formatDate(districtIndex.generated)}.
        </p>
      </section>
    </article>
  );
}
