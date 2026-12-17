import lookupRaw from "@/data/lookup.json";
import { legislators } from "@/lib/legislators";
import { districtsAt, type LocateResult, type LookupFile } from "@/lib/locate";
import { findMembers } from "@/lib/member-search";

const lookup = lookupRaw as unknown as LookupFile;
const GEOCODER =
  "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";

interface GeocoderMatch {
  matchedAddress: string;
  coordinates: { x: number; y: number };
  addressComponents?: { state?: string };
}

/**
 * GET /api/locate?q=... -> legislators with that name, or else the districts
 * at that address.
 * The Census Geocoder doesn't allow browser requests from other sites, so the
 * site asks it here, then finds the districts itself (the geocoder knows only
 * the older U.S. House map).
 */
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (address.length < 3 || address.length > 200) {
    return Response.json({ kind: "not-found" } satisfies LocateResult);
  }
  const matches = findMembers(address, legislators.members);
  if (matches.length > 0) {
    return Response.json({ kind: "members", matches } satisfies LocateResult);
  }
  const url = `${GEOCODER}?${new URLSearchParams({
    address,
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
    return Response.json({ kind: "unavailable" } satisfies LocateResult, {
      status: 502,
    });
  }
  const m = found[0];
  if (!m) return Response.json({ kind: "not-found" } satisfies LocateResult);
  const districts = districtsAt(m.coordinates.x, m.coordinates.y, lookup);
  const result: LocateResult =
    Object.keys(districts).length === 0
      ? { kind: "outside-ca", matchedAddress: m.matchedAddress }
      : { kind: "found", matchedAddress: m.matchedAddress, districts };
  return Response.json(result);
}
