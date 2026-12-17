/** The six big cities: overlapping districts and citywide figures. */
import type { StatBoxProps } from "@/components/StatBox";
import citiesRaw from "@/public/data/cities.json";
import { acs } from "./acs";
import type { ChamberKey } from "./districts";
import { housing, housingBox, type HousingEntry } from "./housing";
import { insurance, insuranceBox, type InsuranceEntry } from "./insurance";
import { money, pct, rentBox, unemploymentBox, vsStatePhrase } from "./stats";
import { data311, days, shortDate, type City311 } from "./three11";
import {
  rents,
  unemployment,
  type RentEntry,
  type UnemploymentEntry,
} from "./trends";

export interface CityData {
  name: string;
  place: string;
  population: number;
  /** Per chamber: [district id, share of the city's residents, share of the district's residents in the city]. */
  districts: Record<ChamberKey, [string, number, number][]>;
  unemployment: UnemploymentEntry | null;
  rent: RentEntry;
  acs: {
    poverty: { value: number; moe: number };
    income: { value: number; moe: number };
  } | null;
  insurance: InsuranceEntry | null;
  housing: (HousingEntry & { planningPeriod: [string, string] }) | null;
  key311: string | null;
  bbox: [number, number, number, number];
}

interface CitiesFile {
  generated: string;
  acsRelease: string;
  cities: Record<string, CityData>;
}

export const cities = citiesRaw as unknown as CitiesFile;
export const CITY_SLUGS = Object.keys(cities.cities);

export function cityBySlug(slug: string): CityData | null {
  return cities.cities[slug] ?? null;
}

function city311Box(c: City311): StatBoxProps | null {
  if (c.response == null) return null;
  const now = c.responseCapped;
  const prev = c.responseCappedPrev;
  let change: StatBoxProps["change"];
  if (now != null && prev != null) {
    const diff = now - prev;
    const flat = Math.abs(diff) < 0.5 || Math.abs(diff) / prev < 0.1;
    change = {
      direction: Math.abs(diff) < 0.05 ? "flat" : diff > 0 ? "up" : "down",
      amount: days(Math.abs(diff)),
      status: flat ? "no-clear-change" : diff > 0 ? "worsening" : "improving",
      since: "from the same 90 days last year",
      note: "little change",
    };
  }
  return {
    label: "311 response time",
    value: days(c.response),
    change,
    comparison: `${c.requests14.toLocaleString("en-US")} requests in the last 14 days`,
    source:
      `Median days to close, ${c.closed90.toLocaleString("en-US")} requests closed in the 90 days to ${shortDate(c.asOf)}; requests closed within an hour of opening are left out. ${c.note ?? ""}`.trim(),
  };
}

/** Citywide stat boxes, in the same order as district pages. */
export function cityBoxes(c: CityData): StatBoxProps[] {
  const boxes: (StatBoxProps | null)[] = [];
  if (c.unemployment) {
    const b = unemploymentBox(
      c.unemployment,
      unemployment.state,
      "ad",
      unemployment.preliminary,
    );
    boxes.push({
      ...b,
      source: b.source.replace(
        "California EDD,",
        "California EDD city estimate,",
      ),
    });
  }
  const r = rentBox(c.rent, rents.state, "ad");
  if (r)
    boxes.push({
      ...r,
      source: r.source.replace(
        "Zillow Observed Rent Index,",
        "Zillow Observed Rent Index, ZIP codes weighted by renters in the city,",
      ),
    });
  const c311 = c.key311 ? data311.cities[c.key311] : null;
  boxes.push(c311 ? city311Box(c311) : null);
  if (c.insurance) {
    const b = insuranceBox(c.insurance, insurance, "ad");
    if (b)
      boxes.push({
        ...b,
        comparison: b.comparison.replace(
          / (Higher|Lower) than \d+% of Assembly districts\./,
          "",
        ),
      });
  }
  if (c.housing) {
    const b = housingBox(c.housing, housing);
    if (b)
      boxes.push({
        ...b,
        source: `California HCD, Annual Progress Reports through ${housing.throughYear}; planning period ${c.housing.planningPeriod[0].slice(0, 4)}–${c.housing.planningPeriod[1].slice(0, 4)}. Permits, not homes finished.`,
      });
  }
  if (c.acs) {
    const p = c.acs.poverty;
    boxes.push({
      label: "Poverty rate",
      value: pct(p.value),
      comparison: vsStatePhrase(p.value, acs.state.poverty_rate.value!),
      source: `Census ACS ${cities.acsRelease}, estimated from block groups · ±${(p.moe * 100).toFixed(1)} points`,
    });
    const i = c.acs.income;
    const st = acs.state.median_income.value!;
    const gap = i.value / st - 1;
    boxes.push({
      label: "Median household income",
      value: money(i.value),
      comparison:
        Math.abs(gap) < 0.03
          ? `About the same as California (${money(st)})`
          : `${Math.round(Math.abs(gap) * 100)}% ${gap > 0 ? "above" : "below"} California (${money(st)})`,
      source: `Census ACS ${cities.acsRelease}, estimated from block groups · ±${money(i.moe)}`,
    });
  }
  return boxes.filter((b): b is StatBoxProps => b != null);
}
