import type { ChangeStatus } from "@/lib/acs";
import styles from "./StatBox.module.css";

export interface StatBoxProps {
  label: string;
  value: string;
  change?: {
    /** Direction of the raw change, for the arrow. */
    direction: "up" | "down" | "flat";
    /** e.g. "0.8 points" or "$2,310" (no sign; the arrow carries it). */
    amount: string;
    status: ChangeStatus;
    /** e.g. "since 2019–2023". */
    since: string;
    /** Shown after a no-clear-change, e.g. "within the margin of error". */
    note?: string;
  };
  comparison: string;
  /** Source and caveats, e.g. "Census ACS 2020–2024 · ±1.1 points". */
  source: string;
}

const STATUS_TEXT: Record<ChangeStatus, string> = {
  improving: "improving",
  worsening: "worsening",
  "no-clear-change": "no clear change",
};

function Arrow({ direction }: { direction: "up" | "down" | "flat" }) {
  if (direction === "flat") {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <rect x="3" y="7" width="10" height="2" rx="1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={direction === "up" ? "M8 3l5 6H9.5v4h-3V9H3z" : "M8 13L3 7h3.5V3h3v4H13z"}
        fill="currentColor"
      />
    </svg>
  );
}

export function StatBox({ label, value, change, comparison, source }: StatBoxProps) {
  return (
    <article className={styles.box}>
      <h3 className="label">{label}</h3>
      <p className={styles.value}>{value}</p>
      {change ? (
        <p className={`${styles.change} ${styles[change.status]}`}>
          <Arrow direction={change.direction} />
          <span>
            {change.direction === "up" ? "Up" : change.direction === "down" ? "Down" : "No change"}{" "}
            {change.direction === "flat" ? null : change.amount} {change.since}
            {change.status === "no-clear-change" && change.note ? `, ${change.note}` : null}
          </span>
          <span className="visually-hidden">, {STATUS_TEXT[change.status]}</span>
        </p>
      ) : null}
      <p className={styles.comparison}>{comparison}</p>
      <p className={styles.source}>{source}</p>
    </article>
  );
}

export function StatBoxSkeleton() {
  return (
    <div className={styles.box} aria-hidden="true">
      <div className={`skeleton ${styles.skLabel}`} />
      <div className={`skeleton ${styles.skValue}`} />
      <div className={`skeleton ${styles.skLine}`} />
      <div className={`skeleton ${styles.skLine}`} />
    </div>
  );
}
