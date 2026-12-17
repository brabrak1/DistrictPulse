import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StatBox, StatBoxSkeleton } from "@/components/StatBox";
import {
  cities,
  cityBoxes,
  cityBySlug,
  CITY_SLUGS,
  type CityData,
} from "@/lib/cities";
import { CHAMBER_LABEL, districtById, type ChamberKey } from "@/lib/districts";
import { formatDate } from "@/lib/format";
import { memberFor } from "@/lib/legislators";
import { data311, top311 } from "@/lib/three11";
import styles from "./page.module.css";

export function generateStaticParams() {
  return CITY_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/city/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = cityBySlug(slug);
  if (!c) return { title: "City not found" };
  return {
    title: `${c.name}: districts and key numbers`,
    description: `The State Senate, Assembly and U.S. House districts that cover ${c.name}, who represents them, and citywide unemployment, rent, 311, housing and more.`,
  };
}

const CHAMBERS: ChamberKey[] = ["sd", "ad", "ca"];
const pct = (v: number) =>
  v >= 0.995 ? "100%" : v < 0.01 ? "under 1%" : `${Math.round(v * 100)}%`;

function DistrictTable({ c, chamber }: { c: CityData; chamber: ChamberKey }) {
  const rows = c.districts[chamber];
  return (
    <div className={styles.tableWrap}>
      <h3 className={styles.tableTitle}>
        {CHAMBER_LABEL[chamber]} districts ({rows.length})
      </h3>
      <table className={styles.table}>
        <caption className="visually-hidden">
          {CHAMBER_LABEL[chamber]} districts covering {c.name}, their
          representatives, and how much of the city each holds
        </caption>
        <thead>
          <tr>
            <th scope="col">District</th>
            <th scope="col">Representative</th>
            <th scope="col" className={styles.num}>
              Of the city
            </th>
            <th scope="col" className={styles.num}>
              Of the district
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([id, cityShare, districtShare]) => {
            const d = districtById[id];
            const m = memberFor(id);
            return (
              <tr key={id}>
                <th scope="row">
                  <Link href={`/district/${id}`}>{d?.label ?? id}</Link>
                </th>
                <td>
                  {m?.status === "vacant" || !m?.name
                    ? "Vacant"
                    : `${m.name}${m.party ? ` (${m.party[0]})` : ""}${m.status === "elect" ? ", elect" : ""}`}
                </td>
                <td className={styles.num}>{pct(cityShare)}</td>
                <td className={styles.num}>{pct(districtShare)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function CityPage({ params }: PageProps<"/city/[slug]">) {
  // Read the URL inside Suspense so every city link shares one instant shell.
  return (
    <Suspense fallback={<CitySkeleton />}>
      <CityContent params={params} />
    </Suspense>
  );
}

function CitySkeleton() {
  return (
    <>
      <section className="card" aria-busy="true" aria-label="Loading city">
        <div className={`skeleton ${styles.skelLabel}`} />
        <div className={`skeleton ${styles.skelTitle}`} />
        <div className={`skeleton ${styles.skelRow}`} />
        <div className={`skeleton ${styles.skelRow}`} />
      </section>
      <section className="card" aria-hidden="true">
        <div className={styles.grid}>
          <StatBoxSkeleton />
          <StatBoxSkeleton />
          <StatBoxSkeleton />
        </div>
      </section>
    </>
  );
}

async function CityContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = cityBySlug(slug);
  if (!c) notFound();
  const boxes = cityBoxes(c);
  const c311 = c.key311 ? data311.cities[c.key311] : null;
  const top = c311 ? top311(c311) : [];
  return (
    <>
      <section className="card" aria-labelledby="city-title">
        <p className="label">City</p>
        <h1 id="city-title" className={`page-title ${styles.title}`}>
          {c.name}
        </h1>
        <p className="small secondary">
          Population {c.population.toLocaleString("en-US")} (2020 Census)
        </p>
        <h2 className={`section-heading ${styles.subhead}`}>
          Districts covering {c.name}
        </h2>
        <p className="small secondary">
          &ldquo;Of the city&rdquo; is the share of {c.name}&apos;s residents
          living in each district; &ldquo;of the district&rdquo; is the share of
          the district&apos;s residents living in {c.name}. Both use the 2020
          Census. Districts holding less than half a percent of the city are
          left out.
        </p>
        {CHAMBERS.map((ch) => (
          <DistrictTable key={ch} c={c} chamber={ch} />
        ))}
        <p className={`small secondary ${styles.source}`}>
          Boundaries: U.S. Census Bureau, TIGER/Line 2026. Representatives:
          senate.ca.gov, assembly.ca.gov and certified November 2026 U.S. House
          results (members-elect take office Jan. 3, 2027). Data as of{" "}
          {formatDate(cities.generated)}.
        </p>
      </section>

      <section className="card" aria-labelledby="city-snapshot">
        <h2 id="city-snapshot" className="section-heading">
          {c.name} snapshot
        </h2>
        <div className={styles.grid}>
          {boxes.map((b) => (
            <StatBox key={b.label} {...b} />
          ))}
        </div>
        {!c311 ? (
          <p className={`small secondary ${styles.note}`}>
            {c.name} doesn&apos;t publish 311 requests as open data in a form
            District Pulse can use yet, so there are no 311 figures here.
          </p>
        ) : null}
        <p className={`small secondary ${styles.source}`}>
          Citywide figures use the same sources as district pages: EDD&apos;s
          own city estimate for unemployment; Zillow ZIP code rents and
          Department of Insurance ZIP code counts for the parts of ZIP codes
          inside the city; the city&apos;s own report to the state for housing
          permits; Census block groups for poverty and income.{" "}
          <Link href="/methodology#cities">How these are calculated</Link>
        </p>
      </section>

      {c311 && top.length > 0 ? (
        <section className="card" aria-labelledby="city-311">
          <h2 id="city-311" className="section-heading">
            What people call 311 about
          </h2>
          <ol className={styles.topList}>
            {top.map((t) => (
              <li key={t.category}>
                <span>{t.category}</span>
                <span className={styles.num}>
                  {t.count.toLocaleString("en-US")} ({Math.round(t.share * 100)}
                  %)
                </span>
              </li>
            ))}
          </ol>
          <p className={`small secondary ${styles.source}`}>
            {c311.requests14.toLocaleString("en-US")} requests in the 14 days to{" "}
            {formatDate(c311.asOf)}. Source: {c311.source}.
          </p>
        </section>
      ) : null}
    </>
  );
}
