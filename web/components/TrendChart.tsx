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

type Format = "percent" | "dollars";

export interface TrendChartProps {
  title: string;
  /** e.g. "Monthly, not seasonally adjusted. California EDD." */
  caption: string;
  districtLabel: string;
  rows: ChartRow[];
  format: Format;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmt(v: number, format: Format): string {
  if (format === "percent") return `${(v * 100).toFixed(1)}%`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

function axisFmt(v: number, format: Format): string {
  if (format === "percent") return `${Math.round(v * 1000) / 10}%`;
  return v >= 10_000 ? `$${Math.round(v / 1000)}K` : `$${v.toLocaleString("en-US")}`;
}

function monthName(m: string): string {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} ${y}`;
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
}: TooltipContentProps<number, string> & { format: Format; districtLabel: string }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as ChartRow;
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipMonth}>{monthName(String(label))}</p>
      <p className={styles.tooltipRow}>
        <span className={styles.keyDistrict} aria-hidden="true" />
        {districtLabel}: <strong>{row.district != null ? fmt(row.district, format) : "No data"}</strong>
      </p>
      <p className={styles.tooltipRow}>
        <span className={styles.keyState} aria-hidden="true" />
        California: <strong>{row.state != null ? fmt(row.state, format) : "No data"}</strong>
      </p>
    </div>
  );
}

export function TrendChart({ title, caption, districtLabel, rows, format }: TrendChartProps) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();
  const headingId = useId();
  const years = rows.filter((r) => r.month.endsWith("-01")).map((r) => r.month);
  const last = [...rows].reverse().find((r) => r.district != null);

  return (
    <figure className={styles.figure} aria-labelledby={headingId}>
      <div className={styles.head}>
        <h3 id={headingId} className={styles.title}>
          {title}
        </h3>
        <button
          type="button"
          className="button button-secondary"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((s) => !s)}
        >
          {showTable ? "Show chart" : "Show table"}
        </button>
      </div>

      <ul className={styles.legend}>
        <li>
          <span className={styles.keyDistrict} aria-hidden="true" />
          {districtLabel}
          {last?.district != null ? ` (${fmt(last.district, format)} in ${monthName(last.month)})` : null}
        </li>
        <li>
          <span className={styles.keyState} aria-hidden="true" />
          California
          {last?.state != null ? ` (${fmt(last.state, format)})` : null}
        </li>
      </ul>

      {showTable ? (
        <div className={styles.tableWrap} id={tableId} tabIndex={0} role="region" aria-label={`${title}, table`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">{districtLabel}</th>
                <th scope="col">California</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.month}>
                  <th scope="row">{monthName(r.month)}</th>
                  <td>{r.district != null ? fmt(r.district, format) : "No data"}</td>
                  <td>{r.state != null ? fmt(r.state, format) : "No data"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={styles.chart} id={tableId} aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} strokeWidth={1} vertical={false} />
              <XAxis
                dataKey="month"
                ticks={years}
                tickFormatter={(m: string) => m.slice(0, 4)}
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
                domain={format === "percent" ? [0, "auto"] : ["auto", "auto"]}
              />
              <Tooltip
                content={(props) => (
                  <ChartTooltip
                    {...(props as TooltipContentProps<number, string>)}
                    format={format}
                    districtLabel={districtLabel}
                  />
                )}
                cursor={{ stroke: "var(--color-text-secondary)", strokeWidth: 1 }}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="state"
                stroke={STATE}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                dot={false}
                activeDot={{ r: 4, stroke: "var(--color-card)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="district"
                stroke={DISTRICT}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 4, stroke: "var(--color-card)", strokeWidth: 2 }}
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
