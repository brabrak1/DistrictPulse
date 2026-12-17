import raw from "@/data/projects.json";
import type { ChamberKey } from "@/lib/districts";

export type ProjectPlace = { name: string; kind: string };

export type StateProject = {
  id: string;
  year: number;
  amount: number;
  text: string;
  recipient: string | null;
  agency: string | null;
  act: string;
  where: string;
  bill: string;
  billDate: string;
  url: string;
  places: ProjectPlace[];
  level: "place" | "county" | null;
  districts: { sd: [string, number][]; ad: [string, number][] };
};

export type FederalProject = {
  id: string;
  fy: number;
  amount: number;
  recipient: string;
  project: string;
  location: string | null;
  members: { name: string; district: string | null; house: "House" | "Senate" }[];
  district: string; // today's U.S. House district, e.g. "ca-12"
  districtNote: string | null;
  agency: string | null;
  bill: string;
  url: string;
};

type Data = {
  generated: string;
  state: {
    source: string;
    firstYear: number;
    lastYear: number;
    asOf: string;
    projects: StateProject[];
  };
  federal?: {
    source: string;
    years: number[];
    skipped: { fy: number; reason: string }[];
    asOf: string;
    projects: FederalProject[];
    terms?: string;
  };
};

export const projects = raw as unknown as Data;

/** A share of a place at or above this counts as "in the district". */
export const IN_DISTRICT = 0.9;

export type PlacedProject = StateProject & { share: number };

export type StateGroups = {
  inDistrict: PlacedProject[];
  sharedPlace: PlacedProject[];
  county: PlacedProject[];
};

export function stateProjectsFor(id: string, chamber: ChamberKey): StateGroups {
  const groups: StateGroups = { inDistrict: [], sharedPlace: [], county: [] };
  if (chamber === "ca") return groups;
  for (const p of projects.state.projects) {
    const hit = p.districts[chamber].find(([d]) => d === id);
    if (!hit) continue;
    const placed = { ...p, share: hit[1] };
    if (p.level === "county") groups.county.push(placed);
    else if (hit[1] >= IN_DISTRICT) groups.inDistrict.push(placed);
    else groups.sharedPlace.push(placed);
  }
  return groups;
}

export function unplacedStateProjects(): StateProject[] {
  return projects.state.projects.filter((p) => p.level === null);
}

export function federalProjectsFor(id: string): FederalProject[] {
  return (projects.federal?.projects ?? []).filter((p) => p.district === id);
}

export function total(list: { amount: number }[]): number {
  return list.reduce((s, p) => s + p.amount, 0);
}

/** "$1.2 million", "$850,000", "$3.4 billion". */
export function formatDollars(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace(/\.0$/, "")} billion`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace(/\.0$/, "")} million`;
  return `$${n.toLocaleString("en-US")}`;
}

/** Projects grouped by year, newest first. */
export function byYear<T>(list: T[], year: (p: T) => number): [number, T[]][] {
  const m = new Map<number, T[]>();
  for (const p of list) {
    const y = year(p);
    if (!m.has(y)) m.set(y, []);
    m.get(y)!.push(p);
  }
  return [...m.entries()].sort((a, b) => b[0] - a[0]);
}

/** Budget Act of 2026 covers fiscal year 2026–27. */
export function fiscalYear(year: number): string {
  return `${year}–${String((year + 1) % 100).padStart(2, "0")}`;
}

/** The bill's words for a project, without the leading amount: "To the City of Perris for ...". */
export function projectWords(text: string): string {
  const t = text.replace(/^\$[\d,]+\s+/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
