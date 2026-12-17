import raw from "@/public/data/311.json";
import type { StatBoxProps } from "@/components/StatBox";
import type { Top311Row } from "@/components/DistrictView";
import { joinNames } from "./format";
import type { Point } from "./trends";

export interface Summary311 {
  requests14: number;
  requestsPrev14: number;
  /** [category, last 14 days, previous 14 days], most requests first. */
  byCategory: [string, number, number][];
  closed90: number;
  /** Median days to close, requests closed in the last 90 days. */
  response: number | null;
  /** Same, leaving out requests open over 180 days, now and a year earlier. */
  responseCapped: number | null;
  responseCappedPrev: number | null;
  series: Point[];
}

export interface City311 extends Summary311 {
  name: string;
  asOf: string;
  source: string;
  terms: string;
  /** Caveat to show wherever this city's figures appear. */
  note: string;
  requests: number;
  geocoded: number;
}

export interface District311 extends Summary311 {
  /** [city key, share of the district's residents], largest first. */
  cities: [string, number][];
  primaryCity: string;
}

interface File311 {
  generated: string;
  categories: string[];
  cities: Record<string, City311>;
  districts: Record<string, District311>;
  zips: Record<string, { requests14: number; response311: number | null }>;
}

export const data311 = raw as unknown as File311;

/** Changes smaller than this share (or half a day) count as little change. */
export const RESPONSE_FLAT = 0.1;
const MIN_PREV_FOR_CHANGE = 10;

export function days(v: number): string {
  const r = v < 10 ? v.toFixed(1).replace(/\.0$/, "") : String(Math.round(v));
  return `${r} ${r === "1" ? "day" : "days"}`;
}

export function shortDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "Los Angeles (78% of residents)" */
export function coverageText(d: District311): string {
  return joinNames(
    d.cities.map(
      ([c, s]) =>
        `${data311.cities[c]?.name ?? c} (${Math.round(s * 100)}% of residents)`,
    ),
  );
}

/** Caveats for the cities a district's figures come from. */
export function cityNotes(d: District311): string {
  return d.cities
    .map(([c]) => data311.cities[c]?.note)
    .filter(Boolean)
    .join(" ");
}

export function response311Box(d: District311): StatBoxProps | null {
  if (d.response == null) return null;
  const city = data311.cities[d.primaryCity];
  const comparison =
    city?.response != null
      ? `${days(d.response)} vs. ${days(city.response).replace(/ days?$/, "")} citywide in ${city.name}`
      : "";
  const now = d.responseCapped;
  const prev = d.responseCappedPrev;
  let change: StatBoxProps["change"];
  if (now != null && prev != null) {
    const diff = now - prev;
    const flat = Math.abs(diff) < 0.5 || Math.abs(diff) / prev < RESPONSE_FLAT;
    change = {
      direction: Math.abs(diff) < 0.05 ? "flat" : diff > 0 ? "up" : "down",
      amount: days(Math.abs(diff)),
      status: flat ? "no-clear-change" : diff > 0 ? "worsening" : "improving",
      since: "from the same 90 days last year",
      note: "little change",
    };
  }
  const asOf = joinNames(
    [
      ...new Set(
        d.cities
          .map(([c]) => data311.cities[c]?.asOf)
          .filter(Boolean) as string[],
      ),
    ]
      .sort()
      .map(shortDate),
  );
  return {
    label: "311 response time",
    value: days(d.response),
    change,
    comparison,
    source:
      `Median days to close, ${d.closed90.toLocaleString("en-US")} requests closed in the 90 days to ${asOf}. Covers the parts of this district in ${coverageText(d)}; requests closed within an hour of opening are left out. ${cityNotes(d)}`.trim(),
  };
}

export function top311(d: Summary311, n = 5): Top311Row[] {
  return d.byCategory
    .filter(([, cur]) => cur > 0)
    .slice(0, n)
    .map(([category, cur, prev]) => ({
      category,
      count: cur,
      share: d.requests14 ? cur / d.requests14 : 0,
      change: prev >= MIN_PREV_FOR_CHANGE ? cur / prev - 1 : null,
    }));
}
