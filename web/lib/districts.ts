import raw from "@/public/data/districts.json";

export type ChamberKey = "sd" | "ad" | "ca";

export const CHAMBERS: ChamberKey[] = ["sd", "ad", "ca"];

export const CHAMBER_LABEL: Record<ChamberKey, string> = {
  sd: "Senate",
  ad: "Assembly",
  ca: "U.S. House",
};

/** Number of districts statewide, used to tell "out of coverage" from "does not exist". */
export const CHAMBER_SIZE: Record<ChamberKey, number> = {
  sd: 40,
  ad: 80,
  ca: 52,
};

export interface DistrictCounty {
  fips: string;
  name: string;
  inScope: boolean;
  areaShare: number;
}

export interface District {
  id: string;
  chamber: ChamberKey;
  number: number;
  label: string;
  name: string;
  /** Touches a first-release county; districts outside get statewide data only. */
  inScope: boolean;
  bbox: [number, number, number, number];
  counties: DistrictCounty[];
  overlaps?: Partial<Record<ChamberKey, string>>;
}

export interface DistrictIndex {
  generated: string;
  scopeBbox: [number, number, number, number];
  sources: Record<string, string>;
  districts: District[];
}

export const districtIndex = raw as unknown as DistrictIndex;

export const districts: District[] = districtIndex.districts;

export const districtById: Record<string, District> = Object.fromEntries(
  districts.map((d) => [d.id, d]),
);

export function districtsInChamber(chamber: ChamberKey): District[] {
  return districts.filter((d) => d.chamber === chamber);
}

/** Bounding box of the in-scope counties: the home map view. */
export const coverageBbox = districtIndex.scopeBbox;

export function districtId(chamber: ChamberKey, n: number): string {
  return `${chamber}-${n}`;
}

export function shortLabel(chamber: ChamberKey, n: number): string {
  return chamber === "ca" ? `CA-${n}` : `${chamber.toUpperCase()} ${n}`;
}
