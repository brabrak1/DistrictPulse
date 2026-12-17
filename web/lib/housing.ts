/** Housing permits vs. the state target (HCD RHNA progress, by city). */
import type { StatBoxProps } from "@/components/StatBox";
import housingRaw from "@/public/data/housing.json";
import { joinNames } from "./format";

export interface HousingEntry {
  permitted: number;
  neededByNow: number;
  rhna: number;
  /** Permitted / needed by now; 1 = on pace. */
  pace: number | null;
  lowIncomePace: number | null;
  /** Share of the district's residents in jurisdictions with figures. */
  coverage?: number;
  /** [name, share of district residents, that jurisdiction's own pace]. */
  jurisdictions?: [string, number, number][];
}

interface HousingFile {
  generated: string;
  source: string;
  url: string;
  throughYear: string;
  state: HousingEntry;
  districts: Record<string, HousingEntry>;
}

export const housing = housingRaw as unknown as HousingFile;

const pct0 = (v: number) => `${Math.round(v * 100)}%`;
const n = (v: number) => v.toLocaleString("en-US");

export function housingBox(
  entry: HousingEntry,
  file: HousingFile,
): StatBoxProps | null {
  if (entry.pace == null) return null;
  const parts = [
    `${n(entry.permitted)} homes permitted through ${file.throughYear}, of about ${n(entry.neededByNow)} needed by then to stay on pace`,
  ];
  if (entry.lowIncomePace != null)
    parts.push(`Lower-income homes: ${pct0(entry.lowIncomePace)} of pace`);
  const places = entry.jurisdictions ?? [];
  if (places.length > 1) {
    parts.push(
      joinNames(places.map(([name, , pace]) => `${name} ${pct0(pace)}`)),
    );
  }
  if (file.state.pace != null)
    parts.push(`California: ${pct0(file.state.pace)}`);
  return {
    label: "Housing permits vs. state target",
    value: `${pct0(entry.pace)} of pace`,
    comparison: parts.join(". "),
    source:
      `California HCD, Annual Progress Reports through ${file.throughYear}. ` +
      "Permits, not homes finished; city figures split by where residents live.",
  };
}
