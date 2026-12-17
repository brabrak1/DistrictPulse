"use client";

import { useState } from "react";
import {
  bucket,
  formatValue,
  METRIC_INFO,
  type MetricKey,
  type ZipFigures,
} from "@/lib/metric-info";
import { useDistrictView, type DistrictViewData } from "./DistrictView";
import styles from "./AreaPanel.module.css";

const CHIPS_SHOWN = 12;
const STEPS = [styles.s1, styles.s2, styles.s3, styles.s4];

/**
 * The map's color key as one stepped bar, lower to higher, with the cut
 * points between steps and a marker under the step that the district (or
 * the selected ZIP code) falls in.
 */
function ScaleLegend({
  metric,
  breaks,
  marker,
}: {
  metric: MetricKey;
  breaks?: [number, number, number];
  marker: { label: string; value: number } | null;
}) {
  const info = METRIC_INFO[metric];
  if (!breaks) return null;
  const f = (v: number) => formatValue(v, info.format);
  const step = marker ? bucket(marker.value, breaks) : -1;
  const population =
    metric === "response311"
      ? "ZIP codes in the five cities with 311 data"
      : "California ZIP codes";
  return (
    <div className={styles.scale}>
      <p className={styles.scaleTitle}>
        Map: ZIP codes by {info.label.toLowerCase()}
      </p>
      <div
        className={styles.scaleBar}
        role="img"
        aria-label={`Color key, lighter to darker: under ${f(breaks[0])}, ${f(breaks[0])} to ${f(breaks[1])}, ${f(breaks[1])} to ${f(breaks[2])}, ${f(breaks[2])} or more. Gray means no data.`}
      >
        {STEPS.map((cls, i) => (
          <span
            key={cls}
            className={`${styles.step} ${cls} ${i === step ? styles.stepMarked : ""}`}
          />
        ))}
      </div>
      <div className={styles.ticks} aria-hidden="true">
        <span className={styles.tickEnd}>Lower</span>
        {breaks.map((b, i) => (
          <span
            key={i}
            className={styles.tick}
            style={{ left: `${(i + 1) * 25}%` }}
          >
            {f(b)}
          </span>
        ))}
        <span className={`${styles.tickEnd} ${styles.tickEndRight}`}>
          Higher
        </span>
      </div>
      {marker && step >= 0 ? (
        <p className={styles.markerText}>
          <span className={styles.markerIcon} aria-hidden="true" />
          {marker.label}: {f(marker.value)}, in the outlined shade
        </p>
      ) : null}
      <p className={styles.note}>
        Darker means a higher {info.label.toLowerCase()}. Each shade holds a
        quarter of {population}, so a shade means the same thing in every
        district.{" "}
        <span className={styles.noDataKey}>
          <span
            className={`${styles.swatch} ${styles.none}`}
            aria-hidden="true"
          />
          No data
        </span>
      </p>
    </div>
  );
}

function ZipCard({
  zip,
  share,
  figures,
  districtLabel,
}: {
  zip: string;
  share: number;
  figures: ZipFigures;
  districtLabel: string;
}) {
  return (
    <section className={styles.zipCard} aria-labelledby="zip-card-title">
      <h3 id="zip-card-title" className={styles.zipTitle}>
        ZIP code {zip}
      </h3>
      <p className={styles.note}>
        {Math.round(share * 1000) / 10}% of {districtLabel} residents live here
        {typeof figures.population === "number"
          ? ` (${figures.population.toLocaleString("en-US")} people in the whole ZIP code)`
          : ""}
        . Its numbers now show in the district snapshot.
        {typeof figures.requests14 === "number"
          ? ` ${figures.requests14.toLocaleString("en-US")} 311 requests in the last 14 days, in its part inside a city with 311 data.`
          : ""}
      </p>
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
                <span
                  className={styles.bar}
                  style={{ width: `${(r.count / max) * 100}%` }}
                />
              </span>
              <span className={styles.barValue}>
                {r.count.toLocaleString("en-US")}
                <span className="visually-hidden">
                  {" "}
                  requests, {Math.round(r.share * 100)}% of all
                </span>
                {r.change != null ? (
                  <span className={styles.barChange}>
                    {r.change >= 0 ? "up" : "down"}{" "}
                    {Math.abs(Math.round(r.change * 100))}%
                    <span className="visually-hidden">
                      {" "}
                      from the previous 14 days
                    </span>
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.note}>
        Changes compare with the previous 14 days, where that period had at
        least 10 requests.
      </p>
      {data.top311Note ? (
        <p className={styles.note}>{data.top311Note}</p>
      ) : null}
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
      {shadeMetric ? (
        <ScaleLegend
          metric={shadeMetric}
          breaks={data.breaks[shadeMetric]}
          marker={
            current
              ? typeof current.figures[shadeMetric] === "number"
                ? {
                    label: `ZIP code ${current.zip}`,
                    value: current.figures[shadeMetric] as number,
                  }
                : null
              : data.districtValues[shadeMetric] != null
                ? {
                    label: `${data.districtLabel} overall`,
                    value: data.districtValues[shadeMetric] as number,
                  }
                : null
          }
        />
      ) : null}

      <div role="group" aria-label="Area" className={styles.chips}>
        <button
          type="button"
          className={styles.chip}
          aria-pressed={!zip}
          onClick={() => setZip(null)}
        >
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
          <button
            type="button"
            className={styles.more}
            aria-expanded={showAll}
            onClick={() => setShowAll((s) => !s)}
          >
            {showAll ? "Show fewer" : `Show all ${data.zips.length} ZIP codes`}
          </button>
        ) : null}
      </div>

      {current ? (
        <ZipCard
          zip={current.zip}
          share={current.share}
          figures={current.figures}
          districtLabel={data.districtLabel}
        />
      ) : null}

      <Top311 data={data} />
    </div>
  );
}
