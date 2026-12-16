import type { Metadata } from "next";
import { acs } from "@/lib/acs";
import { districtIndex } from "@/lib/districts";
import { formatDate } from "@/lib/format";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Methodology and sources",
  description: "How District Pulse draws district boundaries and where its data comes from.",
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
          District Pulse starts with Los Angeles County, the nine Bay Area counties (Alameda, Contra
          Costa, Marin, Napa, San Francisco, San Mateo, Santa Clara, Solano and Sonoma) and
          Sacramento County. Every State Senate, Assembly and U.S. House district that touches one
          of these counties gets data first and is shown in full, with a note naming any other
          counties it covers. Every other district in California can be opened too. It shows
          statewide Census figures, and says &ldquo;No data yet&rdquo; for local data such as 311
          requests until coverage expands.
        </p>
      </section>

      <section>
        <h2 className="section-heading">Boundaries</h2>
        <p>
          District lines come from the Census Bureau&apos;s TIGER/Line files, which are built from
          census blocks and match the official maps exactly. On the map, lines are trimmed to
          California&apos;s shoreline so districts don&apos;t extend into the ocean or the bay.
        </p>
        <p>
          A district counts as touching a county if at least 1 square kilometer of its land lies in
          that county. The county shares shown on district pages are shares of land area. Later
          versions will add shares of population.
        </p>
        <p>
          &ldquo;Overlapping districts&rdquo; lists, for each other chamber, the district that
          shares the most land with the one you are viewing.
        </p>
      </section>

      <section id="census">
        <h2 className="section-heading">Census figures: poverty and income</h2>
        <p>
          Poverty and median household income come from the Census Bureau&apos;s American Community
          Survey (ACS) 5-year estimates, currently {acs.release.current.label}. The poverty rate is
          the share of people whose family income is below the federal poverty line, among people
          whose poverty status can be determined.
        </p>
        <p>
          <strong>Senate and Assembly districts</strong> use the Census Bureau&apos;s own published
          figures for each district.
        </p>
        <p>
          <strong>U.S. House districts</strong> use the 2026 map adopted by Proposition 50. The
          Census Bureau doesn&apos;t publish ACS figures for those districts yet, so District Pulse
          builds them from block groups (areas of roughly 600 to 3,000 people). Each block group is
          split among districts in proportion to the 2020 Census population of its blocks inside
          each one. Counts are added up and rates recalculated; the median income is interpolated
          from the number of households in each income bracket.
        </p>
        <p>
          To check this method, District Pulse runs it for the {v.districts} Senate and Assembly
          districts and compares the results with the Census Bureau&apos;s published figures. The
          typical difference is {pts(v.poverty_rate.median)} percentage points for the poverty rate
          (at most {pts(v.poverty_rate.max)}) and {share(v.median_income.median)} for median income
          (at most {share(v.median_income.max)}).
        </p>
        <p>
          <strong>Changes</strong> compare with the previous release ({acs.release.previous.label}).
          Because the two releases share four of their five years, a change is shown as improving or
          worsening only when it is larger than its margin of error at 90% confidence, using the
          Census Bureau&apos;s formula for overlapping periods. Smaller changes are shown in gray as
          within the margin of error. Earlier incomes are adjusted for inflation with the Consumer
          Price Index (CPI-U).
        </p>
        <p>
          <strong>Comparisons:</strong> poverty is compared with the California rate; income is
          ranked against every other district of the same type statewide.
        </p>
      </section>

      <section id="sources">
        <h2 className="section-heading">Sources</h2>
        <ul>
          <li>
            State Senate and Assembly districts: U.S. Census Bureau, TIGER/Line Shapefiles 2026
            (2021 California Citizens Redistricting Commission maps).
          </li>
          <li>
            U.S. House districts: U.S. Census Bureau, TIGER/Line Shapefiles 2026, 120th Congress
            (the map adopted by Proposition 50 in November 2025 and first used in the 2026
            elections).
          </li>
          <li>Counties: U.S. Census Bureau, TIGER/Line Shapefiles 2026.</li>
          <li>
            Poverty, income and population: U.S. Census Bureau, American Community Survey 5-year
            estimates, {acs.release.current.label} and {acs.release.previous.label}, table-based
            summary files (tables C17002, B19013, B19001, B01003).
          </li>
          <li>Block populations: U.S. Census Bureau, 2020 Census, TIGER/Line 2020 tabulation blocks.</li>
          <li>Inflation: U.S. Bureau of Labor Statistics, CPI-U annual averages.</li>
          <li>State shoreline: U.S. Census Bureau, Cartographic Boundary Files 2025 (1:500,000).</li>
          <li>Basemap: OpenFreeMap, using OpenStreetMap data (© OpenStreetMap contributors).</li>
        </ul>
        <p className="small secondary">
          Boundaries processed {formatDate(districtIndex.generated)}.
        </p>
      </section>
    </article>
  );
}
