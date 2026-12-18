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

export type FederalMember = {
  name: string;
  bioguide: string;
  /** The district the member held when the law passed, e.g. "CA-12" (an older map). */
  district: string;
};

export type FederalProject = {
  id: string;
  fy: number;
  amount: number;
  project: string;
  recipient: string | null;
  agency: string | null;
  account: string | null;
  bill: string;
  law: string;
  url: string;
  members: FederalMember[];
  senators: string | null;
  memberUrl: string | null;
  places: ProjectPlace[];
  /** point: geocoded address; place or county: named in the text; null: nowhere. */
  level: "point" | "place" | "county" | null;
  districts: { ca: [string, number][]; sd: [string, number][]; ad: [string, number][] };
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
    /** Years with no earmarks, or only some laws passed. */
    notes: { fy: number; text: string }[];
    laws: Record<string, string>;
    asOf: string;
    projects: FederalProject[];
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

export type PlacedFederal = FederalProject & { share: number };

export type FederalGroups = {
  /** At a street address in the district, or in a place at least IN_DISTRICT inside it. */
  inDistrict: PlacedFederal[];
  sharedPlace: PlacedFederal[];
  county: PlacedFederal[];
  /** Requested by the district's current member but placed elsewhere or nowhere. */
  byMemberElsewhere: FederalProject[];
};

/** A U.S. House district's federal projects. ``bioguide`` is its current member's. */
export function federalProjectsFor(id: string, bioguide?: string | null): FederalGroups {
  const groups: FederalGroups = { inDistrict: [], sharedPlace: [], county: [], byMemberElsewhere: [] };
  for (const p of projects.federal?.projects ?? []) {
    const hit = p.districts.ca.find(([d]) => d === id);
    if (hit) {
      const placed = { ...p, share: hit[1] };
      if (p.level === "county") groups.county.push(placed);
      else if (hit[1] >= IN_DISTRICT) groups.inDistrict.push(placed);
      else groups.sharedPlace.push(placed);
    } else if (bioguide && p.members.some((m) => m.bioguide === bioguide)) {
      groups.byMemberElsewhere.push(p);
    }
  }
  return groups;
}

export function unplacedFederalProjects(): FederalProject[] {
  return (projects.federal?.projects ?? []).filter((p) => p.level === null);
}

/** Federal fiscal year 2026 runs October 2025 to September 2026. */
export function federalYear(fy: number): string {
  return `Fiscal year ${fy}`;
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
