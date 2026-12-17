import rentsRaw from "@/public/data/rents.json";
import unemploymentRaw from "@/public/data/unemployment.json";
import type { ChangeStatus } from "./acs";

/** [month "YYYY-MM", value] */
export type Point = [string, number];

export interface UnemploymentEntry {
  value: number;
  month: string;
  laborForce: number;
  changeFrom: string | null;
  changeTo: string | null;
  change: number | null;
  status: ChangeStatus | null;
  rank?: number;
  series: Point[];
}

export interface RentEntry {
  value: number | null;
  month?: string;
  previous?: number | null;
  /** Year-over-year change as a share (0.05 = 5%). */
  change?: number | null;
  /** Share of the district's renter households in ZIPs with Zillow data. */
  coverage: number;
  rank?: number;
  series?: Point[];
}

interface UnemploymentFile {
  generated: string;
  source: string;
  latest: string;
  preliminary: boolean;
  state: UnemploymentEntry;
  districts: Record<string, UnemploymentEntry>;
}

interface RentFile {
  generated: string;
  source: string;
  latest: string;
  minCoverage: number;
  state: RentEntry;
  districts: Record<string, RentEntry>;
}

export const unemployment = unemploymentRaw as unknown as UnemploymentFile;
export const rents = rentsRaw as unknown as RentFile;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const SHORT = [
  "Jan.",
  "Feb.",
  "March",
  "April",
  "May",
  "June",
  "July",
  "Aug.",
  "Sept.",
  "Oct.",
  "Nov.",
  "Dec.",
];

/** "2026-10" -> "October 2026" (or "Oct. 2026" with short). */
export function monthLabel(m: string, short = false): string {
  const [y, mm] = m.split("-");
  return `${(short ? SHORT : MONTHS)[Number(mm) - 1]} ${y}`;
}

/** Every month from first to last, inclusive ("YYYY-MM"). */
export function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number);
  const [ly, lm] = last.split("-").map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export interface ChartRow {
  month: string;
  district: number | null;
  state: number | null;
}

/** Join a district and state series on every month, with gaps as null. */
export function joinSeries(district: Point[], state: Point[]): ChartRow[] {
  const all = [...district, ...state].map((p) => p[0]).sort();
  if (all.length === 0) return [];
  const d = new Map(district);
  const s = new Map(state);
  return monthRange(all[0], all[all.length - 1]).map((month) => ({
    month,
    district: d.get(month) ?? null,
    state: s.get(month) ?? null,
  }));
}
