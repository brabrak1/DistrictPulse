/** Client-safe list of city pages: slug, name and map bounds only. */
import indexRaw from "@/public/data/city_index.json";

export interface CityRef {
  slug: string;
  name: string;
  bbox: [number, number, number, number];
}

export const CITY_INDEX = indexRaw as unknown as CityRef[];

export const cityRefBySlug: Record<string, CityRef> = Object.fromEntries(
  CITY_INDEX.map((c) => [c.slug, c]),
);

/** Lowercase, no accents, letters only: "San José" -> "sanjose". */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

/** The city page for a typed name, e.g. "san jose", "City of Oakland" or "SF". */
export function findCity(query: string): CityRef | null {
  const q = normalizeName(
    query
      .trim()
      .replace(/^city of\s+/i, "")
      .replace(/,?\s*(ca|california)$/i, ""),
  );
  if (!q) return null;
  const alias: Record<string, string> = {
    sf: "san-francisco",
    la: "los-angeles",
    sac: "sacramento",
  };
  if (alias[q]) return cityRefBySlug[alias[q]] ?? null;
  return CITY_INDEX.find((c) => normalizeName(c.name) === q) ?? null;
}
