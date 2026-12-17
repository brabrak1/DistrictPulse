/** Client-safe metric helpers (no data imports). */

/** Metrics a stat box can select; the map shades ZIP areas by the selected one. */
export type MetricKey =
  "unemployment" | "rent" | "response311" | "insurance" | "poverty" | "income";

export interface ZipFigures {
  population?: number | null;
  unemployment?: number;
  rent?: number;
  rentChange?: number;
  poverty?: number;
  income?: number;
  /** 311 requests in the last 14 days (cities with 311 data only). */
  requests14?: number;
  /** Median days to close, last 90 days. */
  response311?: number;
  /** Share of home insurance policies up for renewal that weren't renewed. */
  insurance?: number;
}

export type Format = "percent" | "dollars" | "days";

export const METRIC_INFO: Record<
  MetricKey,
  { label: string; short: string; format: Format }
> = {
  unemployment: {
    label: "Unemployment rate",
    short: "Unemployment",
    format: "percent",
  },
  rent: { label: "Typical monthly rent", short: "Rent", format: "dollars" },
  response311: {
    label: "311 response time",
    short: "311 response",
    format: "days",
  },
  insurance: {
    label: "Home insurance non-renewal rate",
    short: "Insurance",
    format: "percent",
  },
  poverty: { label: "Poverty rate", short: "Poverty", format: "percent" },
  income: {
    label: "Median household income",
    short: "Income",
    format: "dollars",
  },
};

export function formatValue(v: number, format: Format): string {
  if (format === "percent") return `${(v * 100).toFixed(1)}%`;
  if (format === "days")
    return `${v.toFixed(v < 10 ? 1 : 0)} ${v === 1 ? "day" : "days"}`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

/** 0-3 for the 4-step map scale, or -1 when the ZIP has no value. */
export function bucket(
  value: number | undefined,
  breaks: [number, number, number] | undefined,
): number {
  if (value == null || !breaks) return -1;
  return value < breaks[0]
    ? 0
    : value < breaks[1]
      ? 1
      : value < breaks[2]
        ? 2
        : 3;
}
