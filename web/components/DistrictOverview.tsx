"use client";

import { Fragment, useId, useLayoutEffect, useRef, useState } from "react";
import type { MetricKey } from "@/lib/metric-info";
import { useDistrictView } from "./DistrictView";
import { StatBox, type StatBoxProps } from "./StatBox";
import { TrendChart, type TrendChartProps } from "./TrendChart";
import styles from "./DistrictOverview.module.css";

export interface OverviewBox extends StatBoxProps {
  metric: MetricKey;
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
  const { metric, setMetric } = useDistrictView();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // Where the clicked box sat on screen, so it stays put when a chart above it
  // closes (Chrome anchors scrolling itself; Safari doesn't).
  const anchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  // If the remembered metric has no box here (e.g. 311 outside cities), use the first one.
  const active = boxes.some((b) => b.metric === metric)
    ? metric
    : boxes[0]?.metric;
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
      <div className={styles.grid}>
        {boxes.map(({ metric: m, ...box }) => (
          <Fragment key={m}>
            <StatBox
              {...box}
              selected={open && m === active}
              controls={panelId}
              onSelect={(e) => select(m, e.currentTarget)}
            />
            {m === active && chart ? (
              <div
                id={panelId}
                className={styles.chartPanel}
                role="region"
                aria-label={`${chart.title} trend`}
              >
                <TrendChart key={active} {...chart} onClose={close} />
              </div>
            ) : null}
          </Fragment>
        ))}
      </div>
    </>
  );
}
