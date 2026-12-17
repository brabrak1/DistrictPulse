"use client";

import { useId, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { ChartRow } from "@/lib/trends";
import styles from "./TrendChart.module.css";

import { formatValue, type Format } from "@/lib/metric-info";

export interface TrendChartProps {
  title: string;
  /** e.g. "Monthly, not seasonally adjusted. California EDD." */
  caption: string;
  districtLabel: string;
  rows: ChartRow[];
  format: Format;
  /** Name of the dashed comparison line. */
  compareLabel?: string;
  /** Rows keyed by year ("2024") instead of month: label each period. */
  periodLabels?: Record<string, string>;
  /** When given, a Close button that hides the chart. */
  onClose?: () => void;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const fmt = formatValue;

function axisFmt(v: number, format: Format): string {
  if (format === "percent") return `${Math.round(v * 1000) / 10}%`;
  if (format === "days") return `${Math.round(v * 10) / 10}`;
  return v >= 10_000
    ? `$${Math.round(v / 1000)}K`
    : `$${v.toLocaleString("en-US")}`;
}

function periodName(m: string, labels?: Record<string, string>): string {
  if (labels?.[m]) return labels[m];
  const [y, mm] = m.split("-");
  return mm ? `${MONTHS[Number(mm) - 1]} ${y}` : y;
}

/** Colors come from the design tokens; read in CSS so they stay in one place. */
const DISTRICT = "var(--color-accent)";
const STATE = "var(--color-text-secondary)";
const GRID = "var(--color-border)";

function ChartTooltip({
  active,
  payload,
  label,
  format,
  districtLabel,
  compareLabel,
  periodLabels,
}: TooltipContentProps<number, string> & {
  format: Format;
  districtLabel: string;
  compareLabel: string;
  periodLabels?: Record<string, string>;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as ChartRow;
  const lines = [
    {
      key: "district",
      name: districtLabel,
      value: row.district,
      cls: styles.keyDistrict,
    },
    {
      key: "state",
      name: compareLabel,
      value: row.state,
      cls: styles.keyState,
    },
  ];
  // The higher value goes on top, matching where the lines sit in the chart;
  // a missing value goes last.
  lines.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipMonth}>
        {periodName(String(label), periodLabels)}
      </p>
      {lines.map((l) => (
        <p key={l.key} className={styles.tooltipRow}>
          <span className={l.cls} aria-hidden="true" />
          {l.name}:{" "}
          <strong>{l.value != null ? fmt(l.value, format) : "No data"}</strong>
        </p>
      ))}
    </div>
  );
}

export function TrendChart({
  title,
  caption,
  districtLabel,
  rows,
  format,
  compareLabel = "California",
  periodLabels,
  onClose,
}: TrendChartProps) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  const headingId = useId();
  const yearly = rows.length > 0 && !rows[0].month.includes("-");
  const years = yearly
    ? rows.map((r) => r.month)
    : rows.filter((r) => r.month.endsWith("-01")).map((r) => r.month);
  const hasCompare = rows.some((r) => r.state != null);
  const last = [...rows].reverse().find((r) => r.district != null);

  return (
    <figure className={styles.figure} aria-labelledby={headingId}>
      <div className={styles.head}>
        <h3 id={headingId} className={styles.title}>
          {title}
        </h3>
        <div className={styles.actions}>
          <button
            type="button"
            className="button button-secondary"
            aria-expanded={showTable}
            aria-controls={tableId}
            onClick={() => setShowTable((s) => !s)}
          >
            {showTable ? "Show chart" : "Show table"}
          </button>
          {onClose ? (
            <button
              type="button"
              className="button button-secondary"
              onClick={onClose}
            >
              Close<span className="visually-hidden"> {title} chart</span>
            </button>
          ) : null}
        </div>
      </div>

      <ul className={styles.legend}>
        <li>
          <span className={styles.keyDistrict} aria-hidden="true" />
          {districtLabel}
          {last?.district != null
            ? ` (${fmt(last.district, format)} in ${periodName(last.month, periodLabels)})`
            : null}
        </li>
        {hasCompare ? (
          <li>
            <span className={styles.keyState} aria-hidden="true" />
            {compareLabel}
            {last?.state != null ? ` (${fmt(last.state, format)})` : null}
          </li>
        ) : null}
      </ul>

      {showTable ? (
        <div
          className={styles.tableWrap}
          id={tableId}
          tabIndex={0}
          role="region"
          aria-label={`${title}, table`}
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">{districtLabel}</th>
                {hasCompare ? <th scope="col">{compareLabel}</th> : null}
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.month}>
                  <th scope="row">{periodName(r.month, periodLabels)}</th>
                  <td>
                    {r.district != null ? fmt(r.district, format) : "No data"}
                  </td>
                  {hasCompare ? (
                    <td>
                      {r.state != null ? fmt(r.state, format) : "No data"}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={styles.chart} id={tableId} aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={rows}
              margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
            >
              <CartesianGrid stroke={GRID} strokeWidth={1} vertical={false} />
              <XAxis
                dataKey="month"
                ticks={years}
                tickFormatter={(m: string) =>
                  periodLabels?.[m] ? periodLabels[m] : m.slice(0, 4)
                }
                tick={{ fill: "var(--color-text-secondary)", fontSize: 12 }}
                tickLine={false}
                axisLine={{ stroke: GRID }}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={(v: number) => axisFmt(v, format)}
                tick={{ fill: "var(--color-text-secondary)", fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                width={56}
                domain={format === "dollars" ? ["auto", "auto"] : [0, "auto"]}
              />
              <Tooltip
                content={(props) => (
                  <ChartTooltip
                    {...(props as TooltipContentProps<number, string>)}
                    format={format}
                    districtLabel={districtLabel}
                    compareLabel={compareLabel}
                    periodLabels={periodLabels}
                  />
                )}
                cursor={{
                  stroke: "var(--color-text-secondary)",
                  strokeWidth: 1,
                }}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="state"
                stroke={STATE}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                dot={
                  yearly
                    ? {
                        r: 4,
                        fill: STATE,
                        stroke: "var(--color-card)",
                        strokeWidth: 2,
                      }
                    : false
                }
                activeDot={{
                  r: 4,
                  stroke: "var(--color-card)",
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="district"
                stroke={DISTRICT}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                dot={
                  yearly
                    ? {
                        r: 4,
                        fill: DISTRICT,
                        stroke: "var(--color-card)",
                        strokeWidth: 2,
                      }
                    : false
                }
                activeDot={{
                  r: 4,
                  stroke: "var(--color-card)",
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <figcaption className={styles.caption}>{caption}</figcaption>
    </figure>
  );
}
