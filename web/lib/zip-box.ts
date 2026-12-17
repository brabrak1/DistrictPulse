/** Stat boxes for one ZIP code: its own figure, compared with the district. Client-safe. */
import type { StatBoxProps } from "@/components/StatBox";
import {
  formatValue,
  METRIC_INFO,
  type MetricKey,
  type ZipFigures,
} from "./metric-info";

/** Rent changes smaller than this count as little change (as for districts). */
const RENT_FLAT = 0.01;

/** How the ZIP's figure compares with the district's, in words. */
export function compareWithDistrict(
  metric: MetricKey,
  zipValue: number,
  districtValue: number,
  districtLabel: string,
): string {
  const format = METRIC_INFO[metric].format;
  const overall = `${districtLabel} overall (${formatValue(districtValue, format)})`;
  const diff = zipValue - districtValue;
  if (format === "percent") {
    const points = Math.abs(diff) * 100;
    if (points < 0.5) return `About the same as ${overall}`;
    return `${points.toFixed(1)} points ${diff > 0 ? "higher" : "lower"} than ${overall}`;
  }
  if (format === "dollars") {
    const pct = districtValue ? Math.abs(diff) / districtValue : 0;
    if (pct < 0.03) return `About the same as ${overall}`;
    return `${Math.round(pct * 100)}% ${diff > 0 ? "higher" : "lower"} than ${overall}`;
  }
  // days
  if (
    Math.abs(diff) < 0.5 ||
    (districtValue && Math.abs(diff) / districtValue < 0.1)
  ) {
    return `About the same as ${overall}`;
  }
  const d = Math.abs(diff);
  const amount = `${d < 10 ? d.toFixed(1).replace(/\.0$/, "") : Math.round(d)} ${d === 1 ? "day" : "days"}`;
  return `${amount} ${diff > 0 ? "slower" : "faster"} than ${overall}`;
}

/**
 * The box for `metric` as it reads for one ZIP code. `districtValue` and
 * `zipSource` come from the district's own box.
 */
export function zipBox(
  metric: MetricKey,
  label: string,
  figures: ZipFigures,
  zip: string,
  districtLabel: string,
  districtValue: number | undefined,
  zipSource: string,
): StatBoxProps {
  const info = METRIC_INFO[metric];
  const v = figures[metric];
  if (typeof v !== "number") {
    return {
      label,
      value: "No data",
      comparison: `No ${info.label.toLowerCase()} figure for ZIP code ${zip}.`,
      source: zipSource,
    };
  }
  let change: StatBoxProps["change"];
  if (metric === "rent" && typeof figures.rentChange === "number") {
    const c = figures.rentChange;
    change = {
      direction: Math.abs(c) < 0.0005 ? "flat" : c > 0 ? "up" : "down",
      amount: `${Math.abs(c * 100).toFixed(1)}%`,
      since: "from a year earlier",
      status:
        Math.abs(c) < RENT_FLAT
          ? "no-clear-change"
          : c > 0
            ? "worsening"
            : "improving",
      note: "little change",
    };
  }
  return {
    label,
    value: formatValue(v, info.format),
    change,
    comparison:
      districtValue != null
        ? compareWithDistrict(metric, v, districtValue, districtLabel)
        : "",
    source: zipSource,
  };
}
