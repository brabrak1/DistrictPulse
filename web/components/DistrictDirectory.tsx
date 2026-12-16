"use client";

import Link from "next/link";
import { CHAMBER_LABEL, districtsInChamber } from "@/lib/districts";
import { useChamber } from "./ChamberContext";
import styles from "./DistrictDirectory.module.css";

/** Every in-scope district of the current chamber, as links. Keyboard alternative to the map. */
export function DistrictDirectory() {
  const { chamber } = useChamber();
  const list = districtsInChamber(chamber);
  return (
    <section className="card" aria-labelledby="directory-heading">
      <h2 id="directory-heading" className="section-heading">
        {CHAMBER_LABEL[chamber]} districts covered
      </h2>
      <p className={`small secondary ${styles.intro}`}>
        {list.length} districts touch Los Angeles County, the nine Bay Area counties or Sacramento
        County. Each is shown in full.
      </p>
      <ul className={styles.list}>
        {list.map((d) => (
          <li key={d.id}>
            <Link href={`/district/${d.id}`} className={styles.chip} aria-label={d.name}>
              {d.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
