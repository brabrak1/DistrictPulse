import zipsRaw from "@/public/data/zips.json";
import { insurance } from "./insurance";
import { data311 } from "./three11";
import type { MetricKey, ZipFigures } from "./metric-info";

interface ZipsFile {
  generated: string;
  /** District id -> [[zip, share of the district's residents], ...], largest first. */
  districts: Record<string, [string, number][]>;
  zips: Record<string, ZipFigures>;
}

export const zipData = zipsRaw as unknown as ZipsFile;

// 311 figures for ZIP codes in cities with 311 data.
for (const [zip, v] of Object.entries(data311.zips)) {
  const z = (zipData.zips[zip] ??= {});
  z.requests14 = v.requests14;
  if (v.response311 != null) z.response311 = v.response311;
}

// Home insurance non-renewal rates (CDI, latest year).
for (const [zip, rate] of Object.entries(insurance.zips)) {
  (zipData.zips[zip] ??= {}).insurance = rate;
}

/** Quartile breaks of a metric across every California ZIP with a value. */
function quartiles(values: number[]): [number, number, number] {
  const s = [...values].sort((a, b) => a - b);
  const q = (p: number) =>
    s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  return [q(0.25), q(0.5), q(0.75)];
}

const allZips = Object.values(zipData.zips);

/** Statewide breaks, so a color means the same thing in every district. */
export const ZIP_BREAKS: Partial<Record<MetricKey, [number, number, number]>> =
  Object.fromEntries(
    (
      [
        "unemployment",
        "rent",
        "poverty",
        "income",
        "response311",
        "insurance",
      ] as const
    )
      .map(
        (k) =>
          [
            k,
            allZips
              .map((z) => z[k])
              .filter((v): v is number => typeof v === "number"),
          ] as const,
      )
      .filter(([, vals]) => vals.length >= 8)
      .map(([k, vals]) => [k, quartiles(vals)]),
  );

export interface DistrictZip {
  zip: string;
  /** Share of the district's residents living in this ZIP. */
  share: number;
  figures: ZipFigures;
}

export function zipsForDistrict(id: string): DistrictZip[] {
  return (zipData.districts[id] ?? []).map(([zip, share]) => ({
    zip,
    share,
    figures: zipData.zips[zip] ?? {},
  }));
}
