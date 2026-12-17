import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DistrictOverview } from "@/components/DistrictOverview";
import { DistrictTabs } from "@/components/DistrictTabs";
import { PublishDistrictView } from "@/components/DistrictView";
import { Insights } from "@/components/Insights";
import { Representative } from "@/components/Representative";
import { StatBoxSkeleton } from "@/components/StatBox";
import { acs, acsFor } from "@/lib/acs";
import {
  CHAMBER_LABEL,
  districtById,
  districts,
  districtIndex,
  type District,
} from "@/lib/districts";
import { formatDate, formatPercent, joinNames } from "@/lib/format";
import { insights, insightsFor } from "@/lib/insights";
import { legislators, memberFor } from "@/lib/legislators";
import { buildOverview } from "@/lib/overview";
import styles from "./page.module.css";

const COMING = ["311 response time"];

export function generateStaticParams() {
  return districts.map((d) => ({ id: d.id }));
}

function getDistrict(id: string): District {
  const d = districtById[id];
  if (!d) notFound();
  return d;
}

export async function generateMetadata({
  params,
}: PageProps<"/district/[id]">): Promise<Metadata> {
  const { id } = await params;
  const d = districtById[id];
  if (!d) return { title: "District not found" };
  const where = joinNames(d.counties.map((c) => `${c.name} County`));
  const m = memberFor(d.id);
  const who = !m?.name
    ? ""
    : m.status === "elect"
      ? ` ${m.name} was elected to this seat in November 2026 and takes office Jan. 3, 2027.`
      : ` Represented by ${m.name}.`;
  return {
    title: `${d.name} (${d.label})`,
    description: `How California's ${d.name} is doing: unemployment, rent, home insurance, poverty, income and more. Covers ${where}.${who}`,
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

async function DistrictContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const d = getDistrict(id);
  const stats = acsFor(d.id);
  const inScope = d.counties.filter((c) => c.inScope);
  const outside = d.counties.filter((c) => !c.inScope);
  const related = (["sd", "ad", "ca"] as const)
    .filter((c) => c !== d.chamber && d.overlaps?.[c])
    .map((c) => districtById[d.overlaps![c]!])
    .filter(Boolean);

  const { boxes, charts, view } = buildOverview(d);
  const coming = COMING.filter(
    (c) =>
      !(c.startsWith("311") && boxes.some((b) => b.metric === "response311")),
  );
  const population = stats?.population.value;
  return (
    <>
      <DistrictTabs id={d.id} chamber={d.chamber} current="overview" />
      <section className="card" aria-labelledby="district-title">
        <p className="label">{CHAMBER_LABEL[d.chamber]}</p>
        <h1 id="district-title" className={`page-title ${styles.title}`}>
          {d.name}
        </h1>
        {d.inScope ? null : (
          <p className={styles.noDataBadge}>Statewide data only</p>
        )}
        {population != null ? (
          <p className={`small secondary ${styles.population}`}>
            Population {Math.round(population).toLocaleString("en-US")} (Census
            ACS {acs.release.current.label})
          </p>
        ) : null}

        <Representative
          member={memberFor(d.id)}
          chamber={d.chamber}
          source={legislators.sources[d.chamber]}
          projects={{
            href: `/district/${d.id}/projects`,
            label:
              d.chamber === "ca"
                ? "See federal projects requested for this district"
                : "See state projects funded in this district",
          }}
        />

        <details className={styles.counties}>
          <summary className={styles.countiesSummary}>
            <span>
              <span className="label">Counties in this district: </span>
              <span className={styles.countiesNames}>
                {joinNames(d.counties.map((c) => c.name))}
              </span>
            </span>
            <svg
              className={styles.chevron}
              width="16"
              height="16"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path
                d="M4 6l4 4 4-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </summary>
          <table className={styles.table}>
            <caption className="visually-hidden">
              Counties in {d.name} and the share of the district&apos;s land
              area in each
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
              This district also covers part of{" "}
              {joinNames(outside.map((c) => `${c.name} County`))}. District
              Pulse shows the whole district, but some local data covers only{" "}
              {joinNames(inScope.map((c) => `${c.name} County`))}.
            </p>
          ) : null}
        </details>

        <p className={`small secondary ${styles.source}`}>
          Boundaries: U.S. Census Bureau, TIGER/Line 2026. Data as of{" "}
          {formatDate(districtIndex.generated)}.
        </p>
      </section>

      <section className="card" aria-labelledby="snapshot-heading">
        <h2 id="snapshot-heading" className="section-heading">
          District snapshot
        </h2>
        <PublishDistrictView data={view} />
        {boxes.length > 0 ? (
          <DistrictOverview boxes={boxes} charts={charts} />
        ) : (
          <p className={styles.noDataText}>No data yet.</p>
        )}
        {coming.length === 0 ? null : d.inScope ? (
          <p className={`small secondary ${styles.note}`}>
            311 figures cover Los Angeles, San Francisco, San Jose, Oakland and
            Sacramento; no part of this district is in those cities.
          </p>
        ) : (
          <p className={`small secondary ${styles.note}`}>
            No data yet for {joinNames(coming)}. District Pulse adds local data
            first for Los Angeles County, the nine Bay Area counties and
            Sacramento County, and for this district when coverage expands
            statewide.
          </p>
        )}
        <p className={`small secondary ${styles.source}`}>
          Unemployment is estimated from EDD city and county figures; rent from
          Zillow ZIP code rents; insurance from Department of Insurance ZIP code
          counts; housing permits from city and county reports to the state.
          Census figures: American Community Survey {acs.release.current.label}{" "}
          5-year estimates (Census files dated{" "}
          {formatDate(acs.release.current.published)}); their changes compare
          with {acs.release.previous.label} and count only when larger than the
          margin of error.{" "}
          {stats?.method === "crosswalk"
            ? "The Census Bureau doesn't publish figures for the 2026 U.S. House map yet, so these are estimated from block groups. "
            : null}
          <Link href="/methodology#district-estimates">
            How these are calculated
          </Link>
        </p>
      </section>

      <Insights
        items={insightsFor(d.id)}
        districtLabel={d.label}
        generated={insights.generated}
      />

      {related.length > 0 ? (
        <section className="card" aria-labelledby="related-heading">
          <h2 id="related-heading" className="section-heading">
            Overlapping districts
          </h2>
          <p className={`small secondary ${styles.note}`}>
            The district in each other chamber that shares the most land with{" "}
            {d.label}.
          </p>
          <ul className={styles.related}>
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/district/${r.id}`}>
                  {r.name} ({r.label})
                </Link>
                {memberFor(r.id)?.name ? (
                  <span className="small secondary">
                    {" "}
                    · {memberFor(r.id)!.name}
                    {memberFor(r.id)!.status === "elect" ? " (elect)" : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
