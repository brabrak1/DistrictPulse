import { describe, expect, it } from "vitest";
import { housingBox, type HousingEntry } from "./housing";
import { insuranceBox, type InsuranceEntry } from "./insurance";

const housingFile = {
  generated: "2026-12-16",
  source: "",
  url: "",
  throughYear: "2025",
  state: {
    permitted: 0,
    neededByNow: 0,
    rhna: 0,
    pace: 0.41,
    lowIncomePace: 0.2,
  },
  districts: {},
};

describe("housingBox", () => {
  it("shows pace, counts and each city's own pace", () => {
    const entry: HousingEntry = {
      permitted: 8344,
      neededByNow: 27910,
      rhna: 50000,
      pace: 0.299,
      lowIncomePace: 0.13,
      jurisdictions: [
        ["Los Angeles", 0.62, 0.32],
        ["Glendale", 0.15, 0.3],
      ],
    };
    const box = housingBox(entry, housingFile)!;
    expect(box.value).toBe("30% of pace");
    expect(box.comparison).toContain("8,344 homes permitted through 2025");
    expect(box.comparison).toContain("Los Angeles 32% and Glendale 30%");
    expect(box.comparison).toContain("California: 41%");
  });

  it("returns nothing without a pace", () => {
    expect(
      housingBox(
        {
          permitted: 0,
          neededByNow: 0,
          rhna: 0,
          pace: null,
          lowIncomePace: null,
        },
        housingFile,
      ),
    ).toBeNull();
  });
});

const entry = (o: Partial<InsuranceEntry>): InsuranceEntry => ({
  rate: 0.089,
  previous: 0.099,
  rateBase: 0.09,
  changePts: -1.0,
  status: "improving",
  nonrenewed: 6862,
  nonrenewedBase: 6636,
  countChange: 0.034,
  rank: 0.48,
  series: [],
  ...o,
});
const insFile = {
  generated: "",
  source: "",
  url: "",
  latest: "2023",
  previous: "2022",
  base: "2020",
  state: entry({ rate: 0.094 }),
  districts: {},
  zips: {},
};

describe("insuranceBox", () => {
  it("shows the rate, the yearly change in points and the count since the base year", () => {
    const box = insuranceBox(entry({}), insFile, "ad")!;
    expect(box.value).toBe("8.9%");
    expect(box.change?.amount).toBe("1.0 point");
    expect(box.change?.direction).toBe("down");
    expect(box.change?.since).toBe("from 2022 to 2023");
    expect(box.comparison).toContain(
      "6,862 policies not renewed in 2023, 3% more than in 2020",
    );
    expect(box.comparison).toContain("California: 9.4%");
  });

  it("calls small count changes about the same", () => {
    const box = insuranceBox(entry({ countChange: 0.01 }), insFile, "ad")!;
    expect(box.comparison).toContain("about the same as in 2020");
  });
});
