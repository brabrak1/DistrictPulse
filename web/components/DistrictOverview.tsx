"use client";

import { Fragment, useId, useLayoutEffect, useRef, useState } from "react";
import type { MetricKey } from "@/lib/metric-info";
import { zipBox } from "@/lib/zip-box";
import { useDistrictView } from "./DistrictView";
import { StatBox, type StatBoxProps } from "./StatBox";
import { TrendChart, type TrendChartProps } from "./TrendChart";
import styles from "./DistrictOverview.module.css";

/** Boxes with ZIP code figures and a trend chart, plus city-level ones without. */
export type BoxKey = MetricKey | "housing";

export interface OverviewBox extends StatBoxProps {
  metric: BoxKey;
  /** The district's own figure, to compare a ZIP code with. */
  districtValue?: number;
  /** Source line when the box shows a ZIP code's figure. */
  zipSource?: string;
}

/**
 * Stat boxes that open their trend chart in place, like a drop-down: the
 * chart spans the full width directly below the row holding the box. The
 * chart follows its box in the DOM, so keyboard and screen-reader order is
 * box, then its chart; the grid's dense packing pulls the boxes that follow
 * up into the rest of that row.
 */
export function DistrictOverview({
  boxes,
  charts,
}: {
  boxes: OverviewBox[];
  charts: Partial<Record<MetricKey, TrendChartProps>>;
}) {
  const { metric, setMetric, zip, setZip, data } = useDistrictView();
  const area = zip && data ? data.zips.find((z) => z.zip === zip) : undefined;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // Where the clicked box sat on screen, so it stays put when a chart above it
  // closes (Chrome anchors scrolling itself; Safari doesn't).
  const anchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  // If the remembered metric has no box here (e.g. 311 outside cities), use the first one.
  const active: MetricKey | undefined = boxes.some((b) => b.metric === metric)
    ? metric
    : (Object.keys(charts) as MetricKey[])[0];
  const chart = open && active ? charts[active] : undefined;

  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a) return;
    const shift = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(shift) > 1) window.scrollBy(0, shift);
  }, [open, active]);

  function close() {
    // Send keyboard focus back to the box that opened the chart.
    const box = document.querySelector<HTMLElement>(
      `[aria-controls="${CSS.escape(panelId)}"]`,
    );
    setOpen(false);
    box?.focus();
  }

  function select(m: MetricKey, el: HTMLElement) {
    anchor.current = { el, top: el.getBoundingClientRect().top };
    if (m === active && open) {
      setOpen(false);
    } else {
      setMetric(m);
      setOpen(true);
    }
  }

  return (
    <>
      <p className={`small secondary ${styles.hint}`}>
        Select a number to open its trend chart and shade the map&apos;s ZIP
        codes by it. Select it again, or Close, to hide the chart.
      </p>
      <div className={styles.areaBar} aria-live="polite">
        {area && data ? (
          <>
            <p className={styles.areaText}>
              Showing <strong>ZIP code {area.zip}</strong>, home to{" "}
              {Math.round(area.share * 1000) / 10}% of {data.districtLabel}{" "}
              residents. Each number is compared with the district overall.
            </p>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setZip(null)}
            >
              Back to whole district
            </button>
          </>
        ) : (
          <p className={styles.areaText}>
            Showing the <strong>whole district</strong>. Pick a ZIP code on the
            map to see its numbers here.
          </p>
        )}
      </div>
      <div className={styles.grid}>
        {boxes.map(({ metric: m, districtValue, zipSource, ...box }) => {
          const selectable = m !== "housing" && charts[m] != null;
          const shown =
            m === "housing"
              ? area && data
                ? {
                    ...box,
                    comparison: `Reported by city, so this is the figure for all of ${data.districtLabel}. ${box.comparison}`,
                  }
                : box
              : area && data
                ? zipBox(
                    m,
                    box.label,
                    area.figures,
                    area.zip,
                    data.districtLabel,
                    districtValue,
                    zipSource ?? "",
                  )
                : box;
          return (
            <Fragment key={m}>
              <StatBox
                {...shown}
                {...(selectable
                  ? {
                      selected: open && m === active,
                      controls: panelId,
                      onSelect: (e: React.MouseEvent<HTMLButtonElement>) =>
                        select(m, e.currentTarget),
                    }
                  : {})}
              />
              {m === active && chart ? (
                <div
                  id={panelId}
                  className={styles.chartPanel}
                  role="region"
                  aria-label={`${chart.title} trend`}
                >
                  {area ? (
                    <p className={styles.chartNote}>
                      This trend is for {data?.districtLabel} as a whole;
                      there&apos;s no history for single ZIP codes.
                    </p>
                  ) : null}
                  <TrendChart key={active} {...chart} onClose={close} />
                </div>
              ) : null}
            </Fragment>
          );
        })}
      </div>
    </>
  );
}
