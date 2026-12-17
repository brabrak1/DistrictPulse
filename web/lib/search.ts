import { findCity, type CityRef } from "./city-index";
import {
  CHAMBER_SIZE,
  districtById,
  districtId,
  shortLabel,
  type ChamberKey,
  type District,
} from "./districts";

export type SearchResult =
  | { kind: "district"; district: District }
  | { kind: "no-such-district"; label: string; max: number }
  | { kind: "city"; city: CityRef }
  /** Not a district or city: ask the server (legislator name, then address). */
  | { kind: "lookup"; query: string }
  | { kind: "empty" };

// Words that name a chamber, mapped to its key. Matched as a prefix of the query.
const CHAMBER_WORDS: [RegExp, ChamberKey][] = [
  [/^(?:sd|state\s*senate|senate|sen\.?)(?:\s*district)?$/, "sd"],
  [/^(?:ad|assembly|asm\.?)(?:\s*district)?$/, "ad"],
  [
    /^(?:ca|cd|congress(?:ional)?|house|u\.?\s*s\.?\s*house)(?:\s*district)?$/,
    "ca",
  ],
];

/**
 * Parse a district query like "AD 52", "sd26", "Senate District 26",
 * "CA-34", "CD 34" or a bare number (uses the current chamber).
 */
export function parseDistrict(
  query: string,
  currentChamber: ChamberKey,
): { chamber: ChamberKey; number: number } | null {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  const bare = q.match(/^(?:district\s*)?#?(\d{1,3})$/);
  if (bare) return { chamber: currentChamber, number: Number(bare[1]) };

  const m = q.match(/^(.*?)[\s\-#]*(\d{1,3})$/);
  if (!m) return null;
  const prefix = m[1].trim().replace(/[\s\-]+$/, "");
  for (const [re, chamber] of CHAMBER_WORDS) {
    if (re.test(prefix)) return { chamber, number: Number(m[2]) };
  }
  return null;
}

export function search(
  query: string,
  currentChamber: ChamberKey,
): SearchResult {
  if (!query.trim()) return { kind: "empty" };
  const parsed = parseDistrict(query, currentChamber);
  if (!parsed) {
    const city = findCity(query);
    return city
      ? { kind: "city", city }
      : { kind: "lookup", query: query.trim() };
  }

  const { chamber, number } = parsed;
  const label = shortLabel(chamber, number);
  if (number < 1 || number > CHAMBER_SIZE[chamber]) {
    return { kind: "no-such-district", label, max: CHAMBER_SIZE[chamber] };
  }
  const district = districtById[districtId(chamber, number)];
  if (!district)
    return { kind: "no-such-district", label, max: CHAMBER_SIZE[chamber] };
  return { kind: "district", district };
}
