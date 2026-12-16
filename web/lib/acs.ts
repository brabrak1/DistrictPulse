import raw from "@/public/data/acs.json";

export type ChangeStatus = "improving" | "worsening" | "no-clear-change";

export interface MetricValue {
  value: number | null;
  /** 90% margin of error. */
  moe: number | null;
  previous?: number | null;
  change?: number | null;
  significant?: boolean;
  status?: ChangeStatus;
  /** Share of other districts of the same type with a lower value (0 to 1). */
  rank?: number | null;
}

export interface AcsEntry {
  /** "published" = Census Bureau's own district figure; "crosswalk" = built from block groups. */
  method: "published" | "crosswalk";
  population: MetricValue;
  poverty_rate: MetricValue;
  rent_burden_rate: MetricValue;
  median_income: MetricValue;
}

export interface Release {
  year: number;
  label: string;
  published: string;
}

interface AcsFile {
  generated: string;
  source: string;
  release: { current: Release; previous: Release };
  state: AcsEntry;
  districts: Record<string, AcsEntry>;
  /** Crosswalk vs published Senate/Assembly figures (absolute differences). */
  validation: {
    districts: number;
    poverty_rate: { median: number; max: number };
    median_income: { median: number; max: number };
  };
}

export const acs = raw as unknown as AcsFile;

export function acsFor(id: string): AcsEntry | null {
  return acs.districts[id] ?? null;
}
