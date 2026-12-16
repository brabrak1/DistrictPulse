"use client";

import Link from "next/link";
import { CHAMBER_LABEL, districtsInChamber, type District } from "@/lib/districts";
import { useChamber } from "./ChamberContext";
import styles from "./DistrictDirectory.module.css";

function ChipList({ list, noData }: { list: District[]; noData?: boolean }) {
  return (
    <ul className={styles.list}>
      {list.map((d) => (
        <li key={d.id}>
          <Link
            href={`/district/${d.id}`}
            className={noData ? `${styles.chip} ${styles.chipNoData}` : styles.chip}
            aria-label={noData ? `${d.name}, Statewide data only` : d.name}
          >
            {d.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Every district of the current chamber, as links. Keyboard alternative to the map. */
export function DistrictDirectory() {
  const { chamber } = useChamber();
  const all = districtsInChamber(chamber);
  const covered = all.filter((d) => d.inScope);
  const noData = all.filter((d) => !d.inScope);
  return (
    <section className="card" aria-labelledby="directory-heading">
      <h2 id="directory-heading" className="section-heading">
        All {all.length} {CHAMBER_LABEL[chamber]} districts
      </h2>

      <h3 className={`label ${styles.group}`}>First-release coverage ({covered.length})</h3>
      <p className="small secondary">
        Touch Los Angeles County, the nine Bay Area counties or Sacramento County. Data is added
        here first.
      </p>
      <ChipList list={covered} />

      <h3 className={`label ${styles.group}`}>Statewide data only ({noData.length})</h3>
      <p className="small secondary">
        Unemployment, rent, poverty and income. Local data like 311 requests and housing permits
        comes when coverage expands statewide.
      </p>
      <ChipList list={noData} noData />
    </section>
  );
}
