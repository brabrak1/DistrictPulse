"use client";

import type { MetricKey } from "@/lib/metric-info";
import { useDistrictView } from "./DistrictView";
import { StatBox, type StatBoxProps } from "./StatBox";
import { TrendChart, type TrendChartProps } from "./TrendChart";
import styles from "./DistrictOverview.module.css";

export interface OverviewBox extends StatBoxProps {
  metric: MetricKey;
}

export function DistrictOverview({
  boxes,
  charts,
}: {
  boxes: OverviewBox[];
  charts: Partial<Record<MetricKey, TrendChartProps>>;
}) {
  const { metric, setMetric } = useDistrictView();
  // If the remembered metric has no box here (e.g. 311 outside cities), show the first one.
  const active = boxes.some((b) => b.metric === metric) ? metric : boxes[0]?.metric;
  const chart = active ? charts[active] : undefined;

  return (
    <>
      <p className={`small secondary ${styles.hint}`}>
        Select a number to see its trend and shade the map&apos;s ZIP codes by it.
      </p>
      <div className={styles.grid}>
        {boxes.map(({ metric: m, ...box }) => (
          <StatBox key={m} {...box} selected={m === active} onSelect={() => setMetric(m)} />
        ))}
      </div>
      <div className={styles.chartPanel}>
        {chart ? <TrendChart key={active} {...chart} /> : null}
      </div>
    </>
  );
}
