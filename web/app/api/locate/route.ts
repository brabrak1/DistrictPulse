import lookupRaw from "@/data/lookup.json";
import placesRaw from "@/data/places.json";
import { legislators } from "@/lib/legislators";
import {
  districtsAt,
  type DistrictShares,
  type LocateResult,
  type LookupFile,
  type PlaceMatch,
} from "@/lib/locate";
import { findMembers } from "@/lib/member-search";
import { placeKey, withState, zipFrom } from "@/lib/query";

const lookup = lookupRaw as unknown as LookupFile;
const places = placesRaw as unknown as {
  places: Record<string, PlaceMatch[]>;
  zips: Record<string, DistrictShares>;
};
const GEOCODER =
  "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
/** Most addresses to offer when a street exists in several cities. */
const MAX_ADDRESSES = 5;

interface GeocoderMatch {
  matchedAddress: string;
  coordinates: { x: number; y: number };
}

const json = (r: LocateResult, status = 200) => Response.json(r, { status });

/**
 * GET /api/locate?q=... answers, in this order: a ZIP code, a California
 * city, town or community, a legislator's name, or a street address.
 *
 * Addresses go to the Census Geocoder (it doesn't allow browser requests from
 * other sites, so the site asks it here). Only its points are used: the
 * districts come from our own boundaries, since the geocoder knows only the
 * older U.S. House map.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 200) return json({ kind: "not-found" });

  const zip = zipFrom(q);
  if (zip) {
    const districts = places.zips[zip];
    return json(
      districts ? { kind: "zip", zip, districts } : { kind: "not-found" },
    );
  }

  const placeMatches = places.places[placeKey(q)];
  if (placeMatches) return json({ kind: "place", matches: placeMatches });

  const members = findMembers(q, legislators.members);
  if (members.length > 0) return json({ kind: "members", matches: members });

  if (!/\d/.test(q)) return json({ kind: "not-found" }); // a street address starts with a number

  const url = `${GEOCODER}?${new URLSearchParams({
    address: withState(q),
    benchmark: "Public_AR_Current",
    format: "json",
  })}`;
  let found: GeocoderMatch[];
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(String(res.status));
    const body = await res.json();
    found = body?.result?.addressMatches ?? [];
  } catch {
    return json({ kind: "unavailable" }, 502);
  }
  if (found.length === 0) return json({ kind: "not-found" });

  const seen = new Set<string>();
  const matches = found
    .filter((m) => !seen.has(m.matchedAddress) && seen.add(m.matchedAddress))
    .map((m) => ({
      matchedAddress: m.matchedAddress,
      districts: districtsAt(m.coordinates.x, m.coordinates.y, lookup),
    }))
    .filter((m) => Object.keys(m.districts).length > 0)
    .slice(0, MAX_ADDRESSES);
  if (matches.length === 0) {
    return json({
      kind: "outside-ca",
      matchedAddress: found[0].matchedAddress,
    });
  }
  return json({ kind: "found", matches });
}
