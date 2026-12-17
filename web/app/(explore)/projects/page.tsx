import type { Metadata } from "next";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import {
  byYear,
  fiscalYear,
  formatDollars,
  projectWords,
  projects,
  total,
  unplacedStateProjects,
} from "@/lib/projects";
import styles from "@/components/Projects.module.css";

export const metadata: Metadata = {
  title: "State projects with no place named",
  description:
    "California budget projects whose bill text names no city, town or county, so District Pulse can't place them in a district.",
};

export default function UnplacedProjectsPage() {
  const list = unplacedStateProjects();
  const years = byYear(list, (p) => p.year);
  return (
    <>
      <section className="card" aria-labelledby="unplaced-title">
        <p className="label">State projects</p>
        <h1 id="unplaced-title" className="page-title">
          Projects with no place named
        </h1>
        <p className={styles.summary}>
          <strong>{list.length.toLocaleString("en-US")}</strong> projects worth{" "}
          <strong>{formatDollars(total(list))}</strong> in the Budget Acts of{" "}
          {projects.state.firstYear} through {projects.state.lastYear} name a
          recipient but no city, town or county, such as a grant to a nonprofit
          or a museum. District Pulse can&apos;t tell which district they&apos;re
          in, so they&apos;re listed here instead of on a district&apos;s page.
        </p>
        <ul className={styles.yearList} aria-label="Jump to a budget year">
          {years.map(([y, rows]) => (
            <li key={y}>
              <a href={`#y${y}`}>
                {y} ({rows.length})
              </a>
            </li>
          ))}
        </ul>
      </section>

      {years.map(([y, rows]) => (
        <section key={y} id={`y${y}`} className="card" aria-labelledby={`h${y}`}>
          <h2 id={`h${y}`} className="section-heading">
            Budget Act of {y}{" "}
            <span className={styles.yearMeta}>
              (fiscal year {fiscalYear(y)}) · {rows.length} projects ·{" "}
              {formatDollars(total(rows))}
            </span>
          </h2>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">
                Budget Act of {y} projects with no place named
              </caption>
              <thead>
                <tr>
                  <th scope="col">Project, as the bill words it</th>
                  <th scope="col" className={styles.num}>
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice()
                  .sort((a, b) => b.amount - a.amount)
                  .map((p) => (
                    <tr key={p.id}>
                      <td>
                        <p className={styles.projectText}>
                          {projectWords(p.text)}
                        </p>
                        <p className={`small secondary ${styles.meta}`}>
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
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <p className={`small secondary ${styles.unplaced}`}>
        Source: {projects.state.source}. Amounts are as last amended, through
        bills chaptered {formatDate(projects.state.asOf)}.{" "}
        <Link href="/methodology#projects">How projects are found and placed</Link>
      </p>
    </>
  );
}
