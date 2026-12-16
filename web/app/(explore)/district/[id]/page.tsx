import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { StatBox, StatBoxSkeleton } from "@/components/StatBox";
import { acs, acsFor } from "@/lib/acs";
import {
  CHAMBER_LABEL,
  districtById,
  districts,
  districtIndex,
  type District,
} from "@/lib/districts";
import { formatDate, formatPercent, joinNames } from "@/lib/format";
import { incomeBox, povertyBox, rentBox, unemploymentBox } from "@/lib/stats";
import { joinSeries, monthLabel, rents, unemployment } from "@/lib/trends";
import { TrendChart } from "@/components/TrendChart";
import styles from "./page.module.css";

const COMING = [
  "311 response time",
  "insurance non-renewals",
  "housing permits",
];

export function generateStaticParams() {
  return districts.map((d) => ({ id: d.id }));
}

function getDistrict(id: string): District {
  const d = districtById[id];
  if (!d) notFound();
  return d;
}

export async function generateMetadata({ params }: PageProps<"/district/[id]">): Promise<Metadata> {
  const { id } = await params;
  const d = districtById[id];
  if (!d) return { title: "District not found" };
  const where = joinNames(d.counties.map((c) => `${c.name} County`));
  return {
    title: `${d.name} (${d.label})`,
    description: `How California's ${d.name} is doing: unemployment, rent, poverty, income and more. Covers ${where}.`,
  };
}

export default function DistrictPage({ params }: PageProps<"/district/[id]">) {
  // Read the URL inside Suspense so every district link shares one instant App Shell.
  return (
    <Suspense fallback={<DistrictSkeleton />}>
      <DistrictContent params={params} />
    </Suspense>
  );
}

function DistrictSkeleton() {
  return (
    <>
      <section className="card" aria-busy="true" aria-label="Loading district">
        <div className={`skeleton ${styles.skelLabel}`} />
        <div className={`skeleton ${styles.skelTitle}`} />
        <div className={`skeleton ${styles.skelRow}`} />
        <div className={`skeleton ${styles.skelRow}`} />
      </section>
      <section className="card" aria-hidden="true">
        <div className={`skeleton ${styles.skelLabel}`} />
        <div className={styles.statGrid}>
          <StatBoxSkeleton />
          <StatBoxSkeleton />
          <StatBoxSkeleton />
          <StatBoxSkeleton />
        </div>
      </section>
    </>
  );
}

async function DistrictContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = getDistrict(id);
  const stats = acsFor(d.id);
  const inScope = d.counties.filter((c) => c.inScope);
  const outside = d.counties.filter((c) => !c.inScope);
  const related = (["sd", "ad", "ca"] as const)
    .filter((c) => c !== d.chamber && d.overlaps?.[c])
    .map((c) => districtById[d.overlaps![c]!])
    .filter(Boolean);

  const jobless = unemployment.districts[d.id];
  const rent = rents.districts[d.id];
  const boxes = [
    jobless ? unemploymentBox(jobless, unemployment.state, d.chamber, unemployment.preliminary) : null,
    rent ? rentBox(rent, rents.state, d.chamber) : null,
    stats ? povertyBox(stats, acs.state, acs.release) : null,
    stats ? incomeBox(stats, acs.state, d.chamber, acs.release) : null,
  ].filter((b) => b !== null);
  const population = stats?.population.value;
  const joblessRows = jobless ? joinSeries(jobless.series, unemployment.state.series) : [];
  const joblessGaps = joblessRows.filter((r) => r.district == null).map((r) => r.month);

  return (
    <>
      <section className="card" aria-labelledby="district-title">
        <p className="label">{CHAMBER_LABEL[d.chamber]}</p>
        <h1 id="district-title" className={`page-title ${styles.title}`}>
          {d.name}
        </h1>
        {d.inScope ? null : <p className={styles.noDataBadge}>Statewide data only</p>}
        {population != null ? (
          <p className={`small secondary ${styles.population}`}>
            Population {Math.round(population).toLocaleString("en-US")} (Census ACS{" "}
            {acs.release.current.label})
          </p>
        ) : null}

        <h2 className={`label ${styles.subhead}`}>Counties in this district</h2>
        <table className={styles.table}>
          <caption className="visually-hidden">
            Counties in {d.name} and the share of the district&apos;s land area in each
          </caption>
          <thead>
            <tr>
              <th scope="col">County</th>
              <th scope="col" className={styles.num}>
                Share of land area
              </th>
            </tr>
          </thead>
          <tbody>
            {d.counties.map((c) => (
              <tr key={c.fips}>
                <th scope="row">
                  {c.name}
                  {d.inScope && !c.inScope ? (
                    <span className={styles.tag}>Outside coverage</span>
                  ) : null}
                </th>
                <td className={styles.num}>{formatPercent(c.areaShare)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {d.inScope && outside.length > 0 ? (
          <p className={`small secondary ${styles.note}`}>
            This district also covers part of {joinNames(outside.map((c) => `${c.name} County`))}.
            District Pulse shows the whole district, but some local data covers only{" "}
            {joinNames(inScope.map((c) => `${c.name} County`))}.
          </p>
        ) : null}

        <p className={`small secondary ${styles.source}`}>
          Boundaries: U.S. Census Bureau, TIGER/Line 2026. Data as of{" "}
          {formatDate(districtIndex.generated)}.
        </p>
      </section>

      <section className="card" aria-labelledby="snapshot-heading">
        <h2 id="snapshot-heading" className="section-heading">
          District snapshot
        </h2>
        {boxes.length > 0 ? (
          <div className={styles.statGrid}>
            {boxes.map((b) => (
              <StatBox key={b.label} {...b} />
            ))}
          </div>
        ) : (
          <p className={styles.noDataText}>No data yet.</p>
        )}
        {d.inScope ? (
          <p className={`small secondary ${styles.note}`}>
            Coming next: {joinNames(COMING)}.
          </p>
        ) : (
          <p className={`small secondary ${styles.note}`}>
            No data yet for {joinNames(COMING)}. District Pulse adds local data first for Los
            Angeles County, the nine Bay Area counties and Sacramento County, and for this district
            when coverage expands statewide.
          </p>
        )}
        <p className={`small secondary ${styles.source}`}>
          Unemployment is estimated from EDD city and county figures; rent from Zillow ZIP code
          rents. Census figures: American Community Survey {acs.release.current.label} 5-year
          estimates (Census files dated {formatDate(acs.release.current.published)}); their changes
          compare with {acs.release.previous.label} and count only when larger than the margin of
          error.{" "}
          {stats?.method === "crosswalk"
            ? "The Census Bureau doesn't publish figures for the 2026 U.S. House map yet, so these are estimated from block groups. "
            : null}
          <Link href="/methodology#district-estimates">How these are calculated</Link>
        </p>
      </section>

      {jobless || rent?.series ? (
        <section className="card" aria-labelledby="trends-heading">
          <h2 id="trends-heading" className="section-heading">
            Trends
          </h2>
          {jobless ? (
            <TrendChart
              title="Unemployment rate"
              districtLabel={d.label}
              format="percent"
              rows={joblessRows}
              caption={`Monthly, not seasonally adjusted, so it rises and falls with the seasons. California EDD, through ${monthLabel(unemployment.latest)}${unemployment.preliminary ? " (preliminary)" : ""}.${joblessGaps.length ? ` EDD has no figures for ${joinNames(joblessGaps.map((m) => monthLabel(m)))}, shown as a gap.` : ""}`}
            />
          ) : null}
          {rent?.series ? (
            <TrendChart
              title="Typical monthly rent"
              districtLabel={d.label}
              format="dollars"
              rows={joinSeries(rent.series, rents.state.series ?? [])}
              caption={`Monthly asking rent for all home types, through ${monthLabel(rents.latest)}. Zillow Observed Rent Index; Data Provided by Zillow Group.`}
            />
          ) : null}
        </section>
      ) : null}

      {related.length > 0 ? (
        <section className="card" aria-labelledby="related-heading">
          <h2 id="related-heading" className="section-heading">
            Overlapping districts
          </h2>
          <p className={`small secondary ${styles.note}`}>
            The district in each other chamber that shares the most land with {d.label}.
          </p>
          <ul className={styles.related}>
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/district/${r.id}`}>
                  {r.name} ({r.label})
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
