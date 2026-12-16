import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  CHAMBER_LABEL,
  districtById,
  districts,
  districtIndex,
  type District,
} from "@/lib/districts";
import { formatDate, formatPercent, joinNames } from "@/lib/format";
import styles from "./page.module.css";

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
    description: `How California's ${d.name} is doing. Covers ${where}.`,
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
    <section className="card" aria-busy="true" aria-label="Loading district">
      <div className={`skeleton ${styles.skelLabel}`} />
      <div className={`skeleton ${styles.skelTitle}`} />
      <div className={`skeleton ${styles.skelRow}`} />
      <div className={`skeleton ${styles.skelRow}`} />
      <div className={`skeleton ${styles.skelRow}`} />
    </section>
  );
}

async function DistrictContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = getDistrict(id);
  const inScope = d.counties.filter((c) => c.inScope);
  const outside = d.counties.filter((c) => !c.inScope);
  const related = (["sd", "ad", "ca"] as const)
    .filter((c) => c !== d.chamber && d.overlaps?.[c])
    .map((c) => districtById[d.overlaps![c]!])
    .filter(Boolean);

  return (
    <>
      <section className="card" aria-labelledby="district-title">
        <p className="label">{CHAMBER_LABEL[d.chamber]}</p>
        <h1 id="district-title" className={`page-title ${styles.title}`}>
          {d.name}
        </h1>
        {d.inScope ? null : <p className={styles.noDataBadge}>No data yet</p>}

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
          Source: U.S. Census Bureau, TIGER/Line 2026. Data as of{" "}
          {formatDate(districtIndex.generated)}.
        </p>
      </section>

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

      <section className="card" aria-labelledby="snapshot-heading">
        <h2 id="snapshot-heading" className="section-heading">
          District snapshot
        </h2>
        {d.inScope ? (
          <p className={`secondary ${styles.note}`}>
            Stats for unemployment, rent, 311 response times, insurance non-renewals, housing
            permits and poverty are being added next. The boundaries shown here are complete.
          </p>
        ) : (
          <>
            <p className={styles.noDataText}>No data yet.</p>
            <p className={`secondary ${styles.note}`}>
              District Pulse starts with districts in Los Angeles County, the nine Bay Area
              counties and Sacramento County. Stats for {d.label} will be added when coverage
              expands statewide. Its boundary and counties above are complete.
            </p>
          </>
        )}
      </section>
    </>
  );
}
