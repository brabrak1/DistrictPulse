/** Find the districts containing a point (server-side address lookup). */
import type { ChamberKey } from "./districts";

type Ring = [number, number][];
export interface LookupShape {
  id: string;
  bbox: [number, number, number, number];
  /** Polygons, each [outer ring, ...holes], of [lon, lat]. */
  polygons: Ring[][];
}
export type LookupFile = Record<ChamberKey, LookupShape[]>;

/** Even-odd ray casting. */
function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function inShape(lon: number, lat: number, s: LookupShape): boolean {
  const [w, so, e, n] = s.bbox;
  if (lon < w || lon > e || lat < so || lat > n) return false;
  return s.polygons.some(
    ([outer, ...holes]) =>
      inRing(lon, lat, outer) && !holes.some((h) => inRing(lon, lat, h)),
  );
}

export function districtsAt(
  lon: number,
  lat: number,
  file: LookupFile,
): DistrictsAt {
  const out: DistrictsAt = {};
  for (const chamber of Object.keys(file) as ChamberKey[]) {
    const hit = file[chamber].find((s) => inShape(lon, lat, s));
    if (hit) out[chamber] = hit.id;
  }
  return out;
}

export type DistrictsAt = Partial<Record<ChamberKey, string>>;
/** Per chamber: [district id, share of the place's or ZIP's residents], largest first. */
export type DistrictShares = Partial<Record<ChamberKey, [string, number][]>>;

export interface PlaceMatch {
  name: string;
  /** city, town or CDP (census-designated place: a community with no city government). */
  kind: string;
  districts: DistrictShares;
}

export type LocateResult =
  /** One or more addresses (several when the street exists in several cities). */
  | {
      kind: "found";
      matches: { matchedAddress: string; districts: DistrictsAt }[];
    }
  | { kind: "place"; matches: PlaceMatch[] }
  | { kind: "zip"; zip: string; districts: DistrictShares }
  | { kind: "members"; matches: { id: string; name: string; status: string }[] }
  | { kind: "not-found" }
  | { kind: "outside-ca"; matchedAddress: string }
  | { kind: "unavailable" };
