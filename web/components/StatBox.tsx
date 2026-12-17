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

interface SelectableProps {
  /** When given, the box is a button that opens its trend chart below it. */
  onSelect?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Whether this box's chart is open. */
  selected?: boolean;
  /** Id of the chart panel the button opens. */
  controls?: string;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={styles.chevron}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path
        d={open ? "M4 10l4-4 4 4" : "M4 6l4 4 4-4"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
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
        d={
          direction === "up"
            ? "M8 3l5 6H9.5v4h-3V9H3z"
            : "M8 13L3 7h3.5V3h3v4H13z"
        }
        fill="currentColor"
      />
    </svg>
  );
}

export function StatBox({
  label,
  value,
  change,
  comparison,
  source,
  onSelect,
  selected,
  controls,
}: StatBoxProps & SelectableProps) {
  const body = (
    <>
      {onSelect ? (
        <span className={styles.labelRow}>
          <span className="label">{label}</span>
          <Chevron open={!!selected} />
        </span>
      ) : (
        <h3 className="label">{label}</h3>
      )}
      <span className={styles.value}>{value}</span>
      {change ? (
        <span className={`${styles.change} ${styles[change.status]}`}>
          <Arrow direction={change.direction} />
          <span>
            {change.direction === "up"
              ? "Up"
              : change.direction === "down"
                ? "Down"
                : "No change"}{" "}
            {change.direction === "flat" ? null : change.amount} {change.since}
            {change.status === "no-clear-change" && change.note
              ? `, ${change.note}`
              : null}
          </span>
          {change.status === "no-clear-change" && change.note ? null : (
            <span className="visually-hidden">
              , {STATUS_TEXT[change.status]}
            </span>
          )}
        </span>
      ) : null}
      <span className={styles.comparison}>{comparison}</span>
      <span className={styles.source}>{source}</span>
    </>
  );
  if (onSelect) {
    return (
      <button
        type="button"
        className={`${styles.box} ${styles.selectable}`}
        aria-expanded={!!selected}
        aria-controls={selected ? controls : undefined}
        onClick={onSelect}
      >
        {body}
      </button>
    );
  }
  return <article className={styles.box}>{body}</article>;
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
