/** Home insurance non-renewals (California Department of Insurance, by ZIP code). */
import type { StatBoxProps } from "@/components/StatBox";
import insuranceRaw from "@/public/data/insurance.json";
import type { ChangeStatus } from "./acs";
import type { ChamberKey } from "./districts";
import { pct, points, rankPhrase } from "./stats";

export interface InsuranceEntry {
  /** Share of policies up for renewal that weren't renewed, latest year. */
  rate: number | null;
  previous: number | null;
  rateBase: number | null;
  /** Change in the rate from the previous year, in percentage points. */
  changePts: number | null;
  status: ChangeStatus | null;
  nonrenewed: number;
  nonrenewedBase: number;
  countChange: number | null;
  rank?: number;
  series: [string, number | null][];
}

interface InsuranceFile {
  generated: string;
  source: string;
  url: string;
  latest: string;
  previous: string;
  base: string;
  state: InsuranceEntry;
  districts: Record<string, InsuranceEntry>;
  /** ZIP -> latest non-renewal rate. */
  zips: Record<string, number>;
}

export const insurance = insuranceRaw as unknown as InsuranceFile;

export const INSURANCE_CAVEAT =
  "Counts every policy not renewed, including homeowners who switched insurers or sold; FAIR Plan policies aren’t included.";

function countPhrase(
  entry: InsuranceEntry,
  latest: string,
  base: string,
): string {
  const n = entry.nonrenewed.toLocaleString("en-US");
  const c = entry.countChange;
  if (c == null) return `${n} policies not renewed in ${latest}`;
  const size =
    Math.abs(c) < 0.03
      ? "about the same as"
      : `${Math.round(Math.abs(c) * 100)}% ${c > 0 ? "more" : "fewer"} than`;
  return `${n} policies not renewed in ${latest}, ${size} in ${base}`;
}

export function insuranceBox(
  entry: InsuranceEntry,
  file: InsuranceFile,
  chamber: ChamberKey,
): StatBoxProps | null {
  if (entry.rate == null) return null;
  const parts = [countPhrase(entry, file.latest, file.base)];
  if (entry.rank != null) parts.push(rankPhrase(entry.rank, chamber));
  if (file.state.rate != null)
    parts.push(`California: ${pct(file.state.rate)}`);
  const change = entry.changePts;
  return {
    label: "Home insurance non-renewals",
    value: pct(entry.rate),
    change:
      change != null && entry.status
        ? {
            direction:
              Math.abs(change) < 0.05 ? "flat" : change > 0 ? "up" : "down",
            amount: points(change / 100),
            status: entry.status,
            since: `from ${file.previous} to ${file.latest}`,
            note: "little change",
          }
        : undefined,
    comparison: `Share of home policies up for renewal that weren’t renewed. ${parts.join(". ")}`,
    source: `California Department of Insurance, ${file.latest} (latest published). ${INSURANCE_CAVEAT}`,
  };
}
