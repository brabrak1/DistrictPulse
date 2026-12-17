"use client";

import { useState } from "react";
import { formatValue, METRIC_INFO, type MetricKey, type ZipFigures } from "@/lib/metric-info";
import { useDistrictView, type DistrictViewData } from "./DistrictView";
import styles from "./AreaPanel.module.css";

const CHIPS_SHOWN = 12;
const SWATCH = [styles.s1, styles.s2, styles.s3, styles.s4];

function ScaleLegend({ metric, breaks }: { metric: MetricKey; breaks?: [number, number, number] }) {
  const info = METRIC_INFO[metric];
  if (!breaks) return null;
  const f = (v: number) => formatValue(v, info.format);
  const ranges = [`Under ${f(breaks[0])}`, `${f(breaks[0])} to ${f(breaks[1])}`, `${f(breaks[1])} to ${f(breaks[2])}`, `${f(breaks[2])} or more`];
  return (
    <div className={styles.scale}>
      <p className={styles.scaleTitle}>ZIP codes by {info.label.toLowerCase()}</p>
      <ul className={styles.scaleList} aria-label={`Map shading: ${info.label}, in quarters of ZIP codes`}>
        {ranges.map((r, i) => (
          <li key={r}>
            <span className={`${styles.swatch} ${SWATCH[i]}`} aria-hidden="true" />
            {r}
          </li>
        ))}
        <li>
          <span className={`${styles.swatch} ${styles.none}`} aria-hidden="true" />
          No data
        </li>
      </ul>
      <p className={styles.note}>
        {metric === "response311"
          ? "Each color holds a quarter of ZIP codes in the five cities with 311 data."
          : "Each color holds a quarter of California ZIP codes."}
      </p>
    </div>
  );
}

const ROWS: { key: keyof ZipFigures; label: string; fmt: (v: number) => string }[] = [
  { key: "unemployment", label: "Unemployment rate", fmt: (v) => formatValue(v, "percent") },
  { key: "rent", label: "Typical monthly rent", fmt: (v) => formatValue(v, "dollars") },
  { key: "rentChange", label: "Rent change, past year", fmt: (v) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%` },
  { key: "response311", label: "311 median days to close", fmt: (v) => formatValue(v, "days") },
  { key: "requests14", label: "311 requests, last 14 days", fmt: (v) => v.toLocaleString("en-US") },
  { key: "poverty", label: "Poverty rate", fmt: (v) => formatValue(v, "percent") },
  { key: "income", label: "Median household income", fmt: (v) => formatValue(v, "dollars") },
  { key: "population", label: "Population (whole ZIP)", fmt: (v) => v.toLocaleString("en-US") },
];

function ZipCard({ zip, share, figures, districtLabel }: { zip: string; share: number; figures: ZipFigures; districtLabel: string }) {
  return (
    <section className={styles.zipCard} aria-labelledby="zip-card-title">
      <h3 id="zip-card-title" className={styles.zipTitle}>
        ZIP code {zip}
      </h3>
      <p className={styles.note}>
        {Math.round(share * 1000) / 10}% of {districtLabel} residents live here. Figures are for the whole ZIP code
        {typeof figures.requests14 === "number" ? "; 311 figures count only its part inside a city with 311 data." : "."}
      </p>
      <dl className={styles.figures}>
        {ROWS.filter((r) => typeof figures[r.key] === "number").map((r) => (
          <div key={r.key} className={styles.figure}>
            <dt>{r.label}</dt>
            <dd>{r.fmt(figures[r.key] as number)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Top311({ data }: { data: DistrictViewData }) {
  if (!data.top311) return null;
  const max = Math.max(...data.top311.map((r) => r.count), 1);
  return (
    <section className={styles.top311} aria-labelledby="top311-title">
      <h3 id="top311-title" className="label">
        Top 311 requests · last 14 days
      </h3>
      {data.top311.length === 0 ? (
        <p className={styles.note}>No 311 requests in the last 14 days.</p>
      ) : (
        <ul className={styles.bars}>
          {data.top311.map((r) => (
            <li key={r.category} className={styles.barRow}>
              <span className={styles.barLabel}>{r.category}</span>
              <span className={styles.barTrack} aria-hidden="true">
                <span className={styles.bar} style={{ width: `${(r.count / max) * 100}%` }} />
              </span>
              <span className={styles.barValue}>
                {r.count.toLocaleString("en-US")}
                <span className="visually-hidden"> requests, {Math.round(r.share * 100)}% of all</span>
                {r.change != null ? (
                  <span className={styles.barChange}>
                    {r.change >= 0 ? "up" : "down"} {Math.abs(Math.round(r.change * 100))}%
                    <span className="visually-hidden"> from the previous 14 days</span>
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.note}>Changes compare with the previous 14 days, where that period had at least 10 requests.</p>
      {data.top311Note ? <p className={styles.note}>{data.top311Note}</p> : null}
    </section>
  );
}

export function AreaPanel() {
  const { metric, zip, setZip, data } = useDistrictView();
  const [showAll, setShowAll] = useState(false);
  if (!data) return null;
  const shadeMetric = data.metrics.includes(metric) ? metric : data.metrics[0];
  const chips = showAll ? data.zips : data.zips.slice(0, CHIPS_SHOWN);
  const current = zip ? data.zips.find((z) => z.zip === zip) : undefined;

  return (
    <div className={styles.panel}>
      {shadeMetric ? <ScaleLegend metric={shadeMetric} breaks={data.breaks[shadeMetric]} /> : null}

      <div role="group" aria-label="Area" className={styles.chips}>
        <button type="button" className={styles.chip} aria-pressed={!zip} onClick={() => setZip(null)}>
          Whole district
        </button>
        {chips.map((z) => (
          <button
            key={z.zip}
            type="button"
            className={styles.chip}
            aria-pressed={zip === z.zip}
            onClick={() => setZip(zip === z.zip ? null : z.zip)}
          >
            {z.zip}
          </button>
        ))}
        {data.zips.length > CHIPS_SHOWN ? (
          <button type="button" className={styles.more} aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
            {showAll ? "Show fewer" : `Show all ${data.zips.length} ZIP codes`}
          </button>
        ) : null}
      </div>

      {current ? (
        <ZipCard zip={current.zip} share={current.share} figures={current.figures} districtLabel={data.districtLabel} />
      ) : null}

      <Top311 data={data} />
    </div>
  );
}
