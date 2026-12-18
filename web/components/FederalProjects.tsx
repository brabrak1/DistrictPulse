import Link from "next/link";
import type { District } from "@/lib/districts";
import { formatPercent } from "@/lib/format";
import { memberFor } from "@/lib/legislators";
import {
  byYear,
  federalProjectsFor,
  formatDollars,
  IN_DISTRICT,
  projects,
  total,
  unplacedFederalProjects,
  type FederalProject,
} from "@/lib/projects";
import { Chevron } from "./StateProjects";
import styles from "./Projects.module.css";

type Row = FederalProject & { share?: number };

/** A U.S. House district's Community Project Funding, with who requested each. */
export function FederalProjects({ district }: { district: District }) {
  const member = memberFor(district.id);
  const bioguide = member?.status === "vacant" ? null : (member?.bioguide ?? null);
  const g = federalProjectsFor(district.id, bioguide);
  const unplaced = unplacedFederalProjects();
  const fed = projects.federal;
  const placed = g.inDistrict.length + g.sharedPlace.length + g.county.length;
  return (
    <>
      <section className="card" aria-labelledby="fed-in-heading">
        <h2 id="fed-in-heading" className="section-heading">
          In {district.label}
        </h2>
        <p className={styles.summary}>
          {g.inDistrict.length === 0 ? (
            <>
              No project was found at an address or in a place wholly inside
              this district.
              {placed > 0 ? " Projects in the cities and counties it shares are below." : null}
            </>
          ) : (
            <>
              <strong>{g.inDistrict.length}</strong>{" "}
              {g.inDistrict.length === 1 ? "project" : "projects"} worth{" "}
              <strong>{formatDollars(total(g.inDistrict))}</strong>, at an
              address in {district.label} or in a place at least{" "}
              {formatPercent(IN_DISTRICT)} inside it.
            </>
          )}
        </p>
        {g.inDistrict.length > 0 ? (
          <FederalTable
            list={g.inDistrict}
            bioguide={bioguide}
            caption={`Federal projects in ${district.label}`}
          />
        ) : null}
        {fed?.notes.length ? (
          <p className={`small secondary ${styles.groupNote}`}>
            {fed.notes.map((n) => `Fiscal year ${n.fy}: ${n.text}`).join(" ")}
          </p>
        ) : null}
      </section>

      {g.sharedPlace.length > 0 ? (
        <details className={`card ${styles.group}`} open={g.inDistrict.length < 5}>
          <summary className={styles.groupSummary}>
            <span>
              <span className={styles.groupTitle}>
                Somewhere in a city {district.label} shares
              </span>
              <span className="small secondary">
                {" "}
                {g.sharedPlace.length} projects · {formatDollars(total(g.sharedPlace))}
              </span>
            </span>
            <Chevron />
          </summary>
          <p className={`small secondary ${styles.groupNote}`}>
            No street address was found, and the project names a city that only
            partly lies in this district. The share is the part of the
            city&apos;s residents who live in {district.label}.
          </p>
          <FederalTable
            list={g.sharedPlace}
            bioguide={bioguide}
            showShare
            caption={`Federal projects in cities ${district.label} shares`}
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
            The project names only a county this district covers part of.
          </p>
          <FederalTable
            list={g.county}
            bioguide={bioguide}
            showShare
            caption={`Federal projects in counties ${district.label} covers`}
          />
        </details>
      ) : null}

      {g.byMemberElsewhere.length > 0 && member?.name ? (
        <details className={`card ${styles.group}`}>
          <summary className={styles.groupSummary}>
            <span>
              <span className={styles.groupTitle}>
                Other projects {member.name} requested
              </span>
              <span className="small secondary">
                {" "}
                {g.byMemberElsewhere.length} projects ·{" "}
                {formatDollars(total(g.byMemberElsewhere))}
              </span>
            </span>
            <Chevron />
          </summary>
          <p className={`small secondary ${styles.groupNote}`}>
            District lines changed in 2021 and again for 2026, so some projects
            a member requested now lie in another district, or name no place
            District Pulse can find.
          </p>
          <FederalTable
            list={g.byMemberElsewhere}
            bioguide={bioguide}
            caption={`Other federal projects requested by ${member.name}`}
          />
        </details>
      ) : null}

      {unplaced.length > 0 ? (
        <p className={`small ${styles.unplaced}`}>
          {unplaced.length.toLocaleString("en-US")} federal projects in
          California name no place District Pulse can find.{" "}
          <Link href="/projects#federal">See projects with no place named</Link>
        </p>
      ) : null}
    </>
  );
}

export function FederalTable({
  list,
  caption,
  bioguide = null,
  showShare = false,
}: {
  list: Row[];
  caption: string;
  bioguide?: string | null;
  showShare?: boolean;
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Project</th>
            <th scope="col" className={styles.num}>
              Amount
            </th>
          </tr>
        </thead>
        {byYear(list, (p) => p.fy).map(([fy, rows]) => (
          <tbody key={fy}>
            <tr className={styles.yearRow}>
              <th scope="rowgroup" colSpan={2}>
                Fiscal year {fy}{" "}
                <span className={styles.yearMeta}>
                  ({rows[0].law}) · {rows.length} {rows.length === 1 ? "project" : "projects"} ·{" "}
                  {formatDollars(total(rows))}
                </span>
              </th>
            </tr>
            {rows
              .slice()
              .sort((a, b) => b.amount - a.amount)
              .map((p) => (
                <FederalRow key={p.id} p={p} bioguide={bioguide} showShare={showShare} />
              ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function FederalRow({
  p,
  bioguide,
  showShare,
}: {
  p: Row;
  bioguide: string | null;
  showShare: boolean;
}) {
  const place = p.places[0];
  const own = bioguide != null && p.members.some((m) => m.bioguide === bioguide);
  return (
    <tr>
      <td>
        <p className={styles.projectText}>{p.project}</p>
        <p className={`small ${styles.meta}`}>
          Requested by{" "}
          {p.members.map((m, i) => (
            <span key={m.bioguide}>
              {i > 0 ? (i === p.members.length - 1 ? " and " : ", ") : null}
              Rep. {m.name} ({m.district} at the time)
            </span>
          ))}
          {p.senators ? <>, with Sen. {p.senators}</> : null}
        </p>
        {own ? <p className={styles.claim}>Requested by this district&apos;s member</p> : null}
        <p className={`small secondary ${styles.meta}`}>
          {p.recipient ? <>{p.recipient} · </> : null}
          {place ? (
            <>
              {place.name}
              {showShare && p.share != null ? (
                <> · {formatPercent(p.share)} of its residents in this district</>
              ) : null}
              {" · "}
            </>
          ) : null}
          {p.agency ? <>{p.agency}{p.account ? `, ${p.account}` : ""} · </> : null}
          {p.bill} ·{" "}
          <a href={p.url} target="_blank" rel="noopener noreferrer">
            Disclosure table
            <span className="visually-hidden"> (PDF, opens in a new tab)</span>
          </a>
        </p>
      </td>
      <td className={styles.num}>${p.amount.toLocaleString("en-US")}</td>
    </tr>
  );
}
