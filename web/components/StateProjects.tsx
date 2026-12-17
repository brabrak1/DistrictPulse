import Link from "next/link";
import type { District } from "@/lib/districts";
import { formatPercent } from "@/lib/format";
import {
  byYear,
  fiscalYear,
  formatDollars,
  projectWords,
  IN_DISTRICT,
  stateProjectsFor,
  total,
  unplacedStateProjects,
  type PlacedProject,
} from "@/lib/projects";
import styles from "./Projects.module.css";

/** A district's state budget projects, grouped by how surely they're in the district. */
export function StateProjects({ district }: { district: District }) {
  const g = stateProjectsFor(district.id, district.chamber);
  const unplaced = unplacedStateProjects();
  return (
    <>
      <section className="card" aria-labelledby="in-district-heading">
        <h2 id="in-district-heading" className="section-heading">
          In places inside {district.label}
        </h2>
        <p className={styles.summary}>
          {g.inDistrict.length === 0 ? (
            <>
              No state project named a place that lies wholly inside this
              district.
              {g.sharedPlace.length > 0
                ? " Projects in the cities it shares are listed below."
                : null}
            </>
          ) : (
            <>
              <strong>{g.inDistrict.length}</strong>{" "}
              {g.inDistrict.length === 1 ? "project" : "projects"} worth{" "}
              <strong>{formatDollars(total(g.inDistrict))}</strong>, in cities,
              towns and communities that lie at least{" "}
              {formatPercent(IN_DISTRICT)} inside {district.label}.
            </>
          )}
        </p>
        {g.inDistrict.length > 0 ? (
          <ProjectTable list={g.inDistrict} caption={`State projects in places inside ${district.label}`} />
        ) : null}
      </section>

      {g.sharedPlace.length > 0 ? (
        // Open by default when little is placed inside the district (most of
        // Los Angeles), so the page doesn't look empty.
        <details className={`card ${styles.group}`} open={g.inDistrict.length < 5}>
          <summary className={styles.groupSummary}>
            <span>
              <span className={styles.groupTitle}>
                Somewhere in a city {district.label} shares
              </span>
              <span className="small secondary">
                {" "}
                {g.sharedPlace.length} projects ·{" "}
                {formatDollars(total(g.sharedPlace))}
              </span>
            </span>
            <Chevron />
          </summary>
          <p className={`small secondary ${styles.groupNote}`}>
            The bill names a city that only partly lies in this district and
            doesn&apos;t say where in the city the project is. The share is the
            part of the city&apos;s residents who live in {district.label}.
          </p>
          <ProjectTable
            list={g.sharedPlace}
            showShare
            caption={`State projects in cities ${district.label} shares`}
          />
        </details>
      ) : null}

      {g.county.length > 0 ? (
        <details className={`card ${styles.group}`}>
          <summary className={styles.groupSummary}>
            <span>
              <span className={styles.groupTitle}>County projects</span>
              <span className="small secondary">
                {" "}
                {g.county.length} projects · {formatDollars(total(g.county))}
              </span>
            </span>
            <Chevron />
          </summary>
          <p className={`small secondary ${styles.groupNote}`}>
            The bill names only a county this district covers part of, such as
            money to the County of Los Angeles.
          </p>
          <ProjectTable
            list={g.county}
            showShare
            caption={`State projects in counties ${district.label} covers`}
          />
        </details>
      ) : null}

      <p className={`small ${styles.unplaced}`}>
        {unplaced.length.toLocaleString("en-US")} more state projects name no
        place at all, like a grant to a statewide nonprofit.{" "}
        <Link href="/projects">See projects with no place named</Link>
      </p>
    </>
  );
}

function ProjectTable({
  list,
  caption,
  showShare = false,
}: {
  list: PlacedProject[];
  caption: string;
  showShare?: boolean;
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Project, as the bill words it</th>
            <th scope="col" className={styles.num}>
              Amount
            </th>
          </tr>
        </thead>
        {byYear(list, (p) => p.year).map(([year, rows]) => (
          <tbody key={year}>
            <tr className={styles.yearRow}>
              <th scope="rowgroup" colSpan={2}>
                Budget Act of {year}{" "}
                <span className={styles.yearMeta}>
                  (fiscal year {fiscalYear(year)}) · {rows.length}{" "}
                  {rows.length === 1 ? "project" : "projects"} ·{" "}
                  {formatDollars(total(rows))}
                </span>
              </th>
            </tr>
            {rows
              .slice()
              .sort((a, b) => b.amount - a.amount)
              .map((p) => (
                <ProjectRow key={p.id} p={p} showShare={showShare} />
              ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function ProjectRow({ p, showShare }: { p: PlacedProject; showShare: boolean }) {
  const place = p.places[0];
  return (
    <tr>
      <td>
        <p className={styles.projectText}>{projectWords(p.text)}</p>
        <p className={`small secondary ${styles.meta}`}>
          {place ? (
            <>
              {place.name}
              {showShare ? <> · {formatPercent(p.share)} of its residents in this district</> : null}
              {" · "}
            </>
          ) : null}
          {p.agency ? <>Paid through {p.agency} · </> : null}
          {p.act}, {p.where} ·{" "}
          <a href={p.url} target="_blank" rel="noopener noreferrer">
            {p.bill}
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </p>
      </td>
      <td className={styles.num}>${p.amount.toLocaleString("en-US")}</td>
    </tr>
  );
}

export function Chevron() {
  return (
    <svg className={styles.chevron} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M4 6l4 4 4-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
