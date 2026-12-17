/** Who represents each district (built by pipeline/districtpulse/legislators.py). */
import legislatorsRaw from "@/public/data/legislators.json";
import type { ChamberKey } from "./districts";

export interface Office {
  kind: "capitol" | "district";
  address: string;
  phone: string | null;
}

export interface Member {
  name: string | null;
  party: string | null;
  photo: string | null;
  website: string | null;
  offices: Office[];
  /** serving; elect = elected, not yet sworn in; vacant. */
  status: "serving" | "elect" | "vacant";
  /** ISO date a member-elect takes office. */
  takesOffice?: string;
  /** For a returning U.S. House member: the district they hold under the old map. */
  currentlyRepresents?: string;
  note?: string;
  /** e.g. "Elected November 2026. Takes office Jan. 3, 2027." */
  statusText?: string;
  bioguide?: string | null;
}

interface LegislatorsFile {
  generated: string;
  sources: Record<ChamberKey, string>;
  houseSource: string;
  members: Record<string, Member>;
}

export const legislators = legislatorsRaw as unknown as LegislatorsFile;

export function memberFor(districtId: string): Member | null {
  return legislators.members[districtId] ?? null;
}

export const TITLE: Record<ChamberKey, string> = {
  sd: "State Senator",
  ad: "Assemblymember",
  ca: "U.S. Representative",
};

export function initials(name: string): string {
  const words = name
    .replace(/\b(Jr|Sr|II|III|IV)\.?$/i, "")
    .split(/\s+/)
    .filter(Boolean);
  return (
    (words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : "")
  ).toUpperCase();
}

/** Plain-language status line (written by the pipeline), or null for a serving member. */
export function statusLine(m: Member): string | null {
  if (m.status === "vacant") return "This seat is vacant.";
  return m.statusText ?? null;
}
