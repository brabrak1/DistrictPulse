import type { StatBoxProps } from "@/components/StatBox";
import type { AcsEntry, MetricValue, Release } from "./acs";
import { CHAMBER_LABEL, type ChamberKey } from "./districts";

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
function direction(change: number | null | undefined, precision: number): "up" | "down" | "flat" {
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
  if (Math.abs(gap) < 0.005) return `About the same as the California average (${pct(state)})`;
  return `${points(gap)} ${gap > 0 ? "above" : "below"} the California average (${pct(state)})`;
}

function sourceLine(entry: AcsEntry, release: Release, moe: string | null): string {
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
          }
        : undefined,
    comparison:
      state.poverty_rate.value != null ? vsStatePhrase(m.value, state.poverty_rate.value) : "",
    source: sourceLine(entry, release.current, m.moe != null ? points(m.moe) : null),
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
  if (state.median_income.value != null) parts.push(`California: ${money(state.median_income.value)}`);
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
          }
        : undefined,
    comparison: parts.join(". "),
    source: sourceLine(entry, release.current, m.moe != null ? money(m.moe) : null),
  };
}
