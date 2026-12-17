"use client";

import { CHAMBER_LABEL } from "@/lib/districts";
import { AreaPanel } from "./AreaPanel";
import { useChamber } from "./ChamberContext";
import { DistrictMap } from "./DistrictMap";
import styles from "./MapCard.module.css";

export function MapCard() {
  const { chamber, selected, city } = useChamber();
  return (
    <section className={`card ${styles.card}`} aria-labelledby="map-heading">
      <h2 id="map-heading" className="label">
        {selected
          ? `${selected.label} boundary`
          : city
            ? `${city.name} and its ${CHAMBER_LABEL[chamber]} districts`
            : `${CHAMBER_LABEL[chamber]} districts`}
      </h2>
      <DistrictMap />
      <ul className={styles.legend} aria-label="Map legend">
        <li>
          <span
            className={`${styles.swatch} ${styles.district}`}
            aria-hidden="true"
          />
          First-release coverage
        </li>
        {selected ? (
          <li>
            <span
              className={`${styles.swatch} ${styles.selected}`}
              aria-hidden="true"
            />
            {selected.label}
          </li>
        ) : null}
        {city ? (
          <li>
            <span
              className={`${styles.swatch} ${styles.city}`}
              aria-hidden="true"
            />
            City of {city.name}
          </li>
        ) : null}
        <li>
          <span
            className={`${styles.swatch} ${styles.noData}`}
            aria-hidden="true"
          />
          Statewide data only
        </li>
        <li>
          <span
            className={`${styles.swatch} ${styles.county}`}
            aria-hidden="true"
          />
          County line
        </li>
      </ul>
      <p className={styles.hint}>
        {selected
          ? "Pick a ZIP code on the map or below to see its numbers. Click another district to open it."
          : city
            ? "Use the Senate, Assembly and U.S. House buttons to switch district type. Click a district to open it."
            : "Click a district on the map to open it."}
      </p>
      {selected ? <AreaPanel /> : null}
    </section>
  );
}
