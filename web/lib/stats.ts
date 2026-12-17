import type { StatBoxProps } from "@/components/StatBox";
import type { AcsEntry, MetricValue, Release } from "./acs";
import { CHAMBER_LABEL, type ChamberKey } from "./districts";
import { monthLabel, type RentEntry, type UnemploymentEntry } from "./trends";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function pct(share: number, digits = 1): string {
  return `${(share * 100).toFixed(digits)}%`;
}

export function points(share: number): string {
  const p = Math.abs(share * 100);
  return `${p.toFixed(1)} ${p.toFixed(1) === "1.0" ? "point" : "points"}`;
}

export function money(n: number): string {
  return usd.format(n);
}

/** Arrow direction; changes that round to zero at display precision are flat. */
function direction(
  change: number | null | undefined,
  precision: number,
): "up" | "down" | "flat" {
  if (change == null || Math.abs(change) < precision / 2) return "flat";
  return change > 0 ? "up" : "down";
}

/** "Higher than 62% of Assembly districts" / "Lower than 70% of ...". */
export function rankPhrase(rank: number, chamber: ChamberKey): string {
  const kind = `${CHAMBER_LABEL[chamber]} districts`;
  if (rank >= 0.5) return `Higher than ${Math.round(rank * 100)}% of ${kind}`;
  return `Lower than ${Math.round((1 - rank) * 100)}% of ${kind}`;
}

/** Comparison with the state for a rate, in points. */
export function vsStatePhrase(value: number, state: number): string {
  const gap = value - state;
  if (Math.abs(gap) < 0.005)
    return `About the same as the California average (${pct(state)})`;
  return `${points(gap)} ${gap > 0 ? "above" : "below"} the California average (${pct(state)})`;
}

function sourceLine(
  entry: AcsEntry,
  release: Release,
  moe: string | null,
): string {
  const parts = [`Census ACS ${release.label}`];
  if (moe) parts.push(`±${moe}`);
  if (entry.method === "crosswalk") parts.push("estimated from block groups");
  return parts.join(" · ");
}

export function povertyBox(
  entry: AcsEntry,
  state: AcsEntry,
  release: { current: Release; previous: Release },
): StatBoxProps | null {
  const m: MetricValue = entry.poverty_rate;
  if (m.value == null) return null;
  return {
    label: "Poverty rate",
    value: pct(m.value),
    change:
      m.change != null && m.status
        ? {
            direction: direction(m.change, 0.001),
            amount: points(m.change),
            status: m.status,
            since: `since ${release.previous.label}`,
            note: "within the margin of error",
          }
        : undefined,
    comparison:
      state.poverty_rate.value != null
        ? vsStatePhrase(m.value, state.poverty_rate.value)
        : "",
    source: sourceLine(
      entry,
      release.current,
      m.moe != null ? points(m.moe) : null,
    ),
  };
}

export function incomeBox(
  entry: AcsEntry,
  state: AcsEntry,
  chamber: ChamberKey,
  release: { current: Release; previous: Release },
): StatBoxProps | null {
  const m = entry.median_income;
  if (m.value == null) return null;
  const parts: string[] = [];
  if (m.rank != null) parts.push(rankPhrase(m.rank, chamber));
  if (state.median_income.value != null)
    parts.push(`California: ${money(state.median_income.value)}`);
  return {
    label: "Median household income",
    value: m.value >= 250_000 ? "$250,000+" : money(m.value),
    change:
      m.change != null && m.status
        ? {
            direction: direction(m.change, 1),
            amount: money(Math.abs(m.change)),
            status: m.status,
            since: `since ${release.previous.label}, after inflation`,
            note: "within the margin of error",
          }
        : undefined,
    comparison: parts.join(". "),
    source: sourceLine(
      entry,
      release.current,
      m.moe != null ? money(m.moe) : null,
    ),
  };
}

export function yearBefore(month: string): string {
  return `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
}

/** "from Sept. 2025 to Sept. 2026" */
function fromTo(from: string, to: string): string {
  return `from ${monthLabel(from, true)} to ${monthLabel(to, true)}`;
}

/** Rent changes smaller than this share are shown as little change. */
export const RENT_FLAT = 0.01;

export function unemploymentBox(
  entry: UnemploymentEntry,
  state: UnemploymentEntry,
  chamber: ChamberKey,
  preliminary: boolean,
): StatBoxProps {
  const parts: string[] = [];
  if (entry.rank != null) parts.push(rankPhrase(entry.rank, chamber));
  parts.push(`California: ${pct(state.value)}`);
  let source = `California EDD, ${monthLabel(entry.month)}${preliminary ? " (preliminary)" : ""} · not seasonally adjusted`;
  if (entry.changeTo && entry.changeTo !== entry.month) {
    const missing = yearBefore(entry.month);
    source += `. EDD has no figure for ${monthLabel(missing, true)}, so the change uses ${monthLabel(entry.changeTo, true)}`;
  }
  return {
    label: "Unemployment rate",
    value: pct(entry.value),
    change:
      entry.change != null && entry.status && entry.changeFrom && entry.changeTo
        ? {
            direction: direction(entry.change, 0.001),
            amount: points(entry.change),
            status: entry.status,
            since: fromTo(entry.changeFrom, entry.changeTo),
            note: "little change",
          }
        : undefined,
    comparison: parts.join(". "),
    source,
  };
}

export function rentBox(
  entry: RentEntry,
  state: RentEntry,
  chamber: ChamberKey,
): StatBoxProps | null {
  if (entry.value == null || !entry.month) return null;
  const parts: string[] = [];
  if (entry.rank != null) parts.push(rankPhrase(entry.rank, chamber));
  if (state.value != null) parts.push(`California: ${money(state.value)}`);
  let source = `Zillow Observed Rent Index, ${monthLabel(entry.month)}. Data Provided by Zillow Group.`;
  if (entry.coverage < 0.9) {
    source += ` ZIPs with Zillow data hold ${Math.round(entry.coverage * 100)}% of this district\u2019s renter households.`;
  }
  const change = entry.change;
  const status =
    change == null
      ? null
      : Math.abs(change) < RENT_FLAT
        ? "no-clear-change"
        : change > 0
          ? "worsening"
          : "improving";
  const yearAgo = yearBefore(entry.month);
  return {
    label: "Typical monthly rent",
    value: money(entry.value),
    change:
      change != null && status
        ? {
            direction: direction(change, 0.001),
            amount: `${Math.abs(change * 100).toFixed(1)}%`,
            status,
            since: fromTo(yearAgo, entry.month),
            note: "little change",
          }
        : undefined,
    comparison: parts.join(". "),
    source,
  };
}
