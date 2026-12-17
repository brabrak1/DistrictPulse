/** Small helpers for reading what someone typed into search (server and client). */
import { normalizeName } from "./city-index";

const STATE_SUFFIX =
  /,?\s*(?:ca|calif\.?|california)(?:\s+\d{5}(?:-\d{4})?)?\s*$/i;

/** "90814" or "90814-1234" -> "90814". */
export function zipFrom(query: string): string | null {
  const m = query.trim().match(/^(\d{5})(?:-\d{4})?$/);
  return m ? m[1] : null;
}

/** Place name key: "City of Pasadena, CA" -> "pasadena". */
export function placeKey(query: string): string {
  return normalizeName(
    query
      .trim()
      .replace(STATE_SUFFIX, "")
      .replace(/^(?:the\s+)?city\s+of\s+/i, ""),
  );
}

/**
 * The Census Geocoder finds nothing without a city, state or ZIP, so an
 * address typed without a state or ZIP is searched within California.
 */
export function withState(address: string): string {
  const a = address.trim().replace(/[,\s]+$/, "");
  const parts = a.split(",").map((p) => p.trim());
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  // Already has a ZIP, or ends in a state code or name ("Washington, DC").
  if (/\b\d{5}(?:-\d{4})?$/.test(a) || STATE_SUFFIX.test(a)) return a;
  if (
    /^[A-Za-z]{2}$/.test(last) ||
    /^(?:new|north|south|west|rhode|district)\s|^(?:nevada|oregon|arizona|washington|texas|florida|hawaii|alaska)$/i.test(
      last,
    )
  ) {
    return a;
  }
  return `${a}, CA`;
}

/** Drop a leading title: "Senator Wiener", "Asm. Haney", "Rep. Lieu". */
export function stripTitle(query: string): string {
  return query
    .trim()
    .replace(
      /^(?:(?:the\s+)?hon(?:orable|\.)?\s+)?(?:state\s+)?(?:senator|sen\.?|assembly\s*(?:member|man|woman)|asm\.?|am\.?|representative|rep\.?|congress\s*(?:man|woman|member|person)|council\s*member|mr\.?|ms\.?|mrs\.?|dr\.?)\s+/i,
      "",
    );
}
