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
): Partial<Record<ChamberKey, string>> {
  const out: Partial<Record<ChamberKey, string>> = {};
  for (const chamber of Object.keys(file) as ChamberKey[]) {
    const hit = file[chamber].find((s) => inShape(lon, lat, s));
    if (hit) out[chamber] = hit.id;
  }
  return out;
}

export type LocateResult =
  | {
      kind: "found";
      matchedAddress: string;
      districts: Partial<Record<ChamberKey, string>>;
    }
  | { kind: "members"; matches: { id: string; name: string; status: string }[] }
  | { kind: "not-found" }
  | { kind: "outside-ca"; matchedAddress: string }
  | { kind: "unavailable" };
