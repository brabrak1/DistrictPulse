import type { Metadata } from "next";
import { districtIndex } from "@/lib/districts";
import { formatDate } from "@/lib/format";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Methodology and sources",
  description: "How District Pulse draws district boundaries and where its data comes from.",
};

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
          counties it covers. Every other district in California can be opened too; it shows its
          boundary and counties and says &ldquo;No data yet&rdquo; until coverage expands.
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
