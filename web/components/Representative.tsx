import Link from "next/link";
import type { ChamberKey } from "@/lib/districts";
import { initials, statusLine, TITLE, type Member } from "@/lib/legislators";
import styles from "./Representative.module.css";

const PARTY_SHORT: Record<string, string> = {
  Democrat: "D",
  Republican: "R",
  Independent: "I",
};

/** Name, party, photo and offices of a district's member (or member-elect). */
export function Representative({
  member,
  chamber,
  source,
  projects,
}: {
  member: Member | null;
  chamber: ChamberKey;
  source: string;
  /** Link to the district's projects tab. */
  projects?: { href: string; label: string };
}) {
  if (!member) return null;
  const status = statusLine(member);
  const title =
    member.status === "elect" ? `${TITLE[chamber]}-elect` : TITLE[chamber];
  return (
    <div className={styles.rep}>
      {member.status === "vacant" || !member.name ? (
        <div className={styles.body}>
          <p className="label">{TITLE[chamber]}</p>
          <p className={styles.name}>Vacant</p>
          {projects ? (
            <p className={`small ${styles.projects}`}>
              <Link href={projects.href}>{projects.label}</Link>
            </p>
          ) : null}
          <p className={`small secondary ${styles.source}`}>Source: {source}</p>
        </div>
      ) : (
        <>
          {member.photo ? (
            // External portraits from the Legislature and the unitedstates project.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className={styles.photo}
              src={member.photo}
              alt={`Portrait of ${member.name}`}
              width={72}
              height={90}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className={styles.initials} aria-hidden="true">
              {initials(member.name)}
            </div>
          )}
          <div className={styles.body}>
            <p className="label">{title}</p>
            <p className={styles.name}>
              {member.name}
              {member.party ? (
                <span className={styles.party}>
                  {" "}
                  ({PARTY_SHORT[member.party] ?? member.party})
                  <span className="visually-hidden">, {member.party}</span>
                </span>
              ) : null}
            </p>
            {status ? <p className={styles.status}>{status}</p> : null}
            {member.currentlyRepresents ? (
              <p className="small secondary">
                Now represents {member.currentlyRepresents} under the old map.
              </p>
            ) : null}
            {member.note ? (
              <p className="small secondary">{member.note}</p>
            ) : null}
            {member.offices.length > 0 ? (
              <ul className={styles.offices}>
                {member.offices.map((o, i) => (
                  <li key={i} className="small">
                    <span className={styles.officeKind}>
                      {o.kind === "capitol"
                        ? "Capitol office"
                        : "District office"}
                      :
                    </span>{" "}
                    {o.address}
                    {o.phone ? (
                      <>
                        {" · "}
                        <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`}>
                          {o.phone}
                        </a>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {member.website ? (
              <p className="small">
                <a
                  href={member.website}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Official website
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              </p>
            ) : null}
            {projects ? (
              <p className={`small ${styles.projects}`}>
                <Link href={projects.href}>{projects.label}</Link>
              </p>
            ) : null}
            <p className={`small secondary ${styles.source}`}>
              Source: {source}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
