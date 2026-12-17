import { describe, expect, it, vi } from "vitest";

vi.mock("@/public/data/311.json", () => ({
  default: {
    generated: "2026-12-16",
    categories: [],
    cities: {
      los_angeles: {
        name: "Los Angeles",
        asOf: "2026-12-16",
        response: 5,
        series: [],
        note: "",
      },
      long_city: {
        name: "Elsewhere",
        asOf: "2026-11-29",
        response: 3,
        series: [],
        note: "No bulky pickups.",
      },
    },
    districts: {},
    zips: {},
  },
}));

const { response311Box, top311 } = await import("./three11");

const base = {
  requests14: 200,
  requestsPrev14: 150,
  byCategory: [
    ["Bulky item pickup", 80, 40],
    ["Graffiti removal", 60, 5],
    ["Pothole", 0, 3],
  ] as [string, number, number][],
  closed90: 1234,
  response: 9,
  responseCapped: 8,
  responseCappedPrev: 6,
  series: [],
  cities: [["los_angeles", 0.78]] as [string, number][],
  primaryCity: "los_angeles",
};

describe("311 response box", () => {
  it("compares with the citywide median, as in the spec", () => {
    const box = response311Box(base)!;
    expect(box.value).toBe("9 days");
    expect(box.comparison).toBe("9 days vs. 5 citywide in Los Angeles");
    expect(box.source).toContain(
      "1,234 requests closed in the 90 days to Dec 16, 2026",
    );
    expect(box.source).toContain("Los Angeles (78% of residents)");
  });

  it("treats slower responses as worsening", () => {
    expect(response311Box(base)!.change).toMatchObject({
      direction: "up",
      amount: "2 days",
      status: "worsening",
    });
  });

  it("calls small changes little change", () => {
    const box = response311Box({
      ...base,
      responseCapped: 6.3,
      responseCappedPrev: 6,
    })!;
    expect(box.change?.status).toBe("no-clear-change");
  });

  it("is hidden without enough closed requests", () => {
    expect(response311Box({ ...base, response: null })).toBeNull();
  });

  it("names each city's data date when they differ", () => {
    const box = response311Box({
      ...base,
      cities: [
        ["los_angeles", 0.5],
        ["long_city", 0.2],
      ],
    })!;
    expect(box.source).toContain("Nov 29, 2026 and Dec 16, 2026");
    expect(box.source).toMatch(/No bulky pickups\.$/);
  });
});

describe("top 311 requests", () => {
  it("lists categories with share and change, skipping thin baselines", () => {
    const rows = top311(base);
    expect(rows.map((r) => r.category)).toEqual([
      "Bulky item pickup",
      "Graffiti removal",
    ]);
    expect(rows[0]).toMatchObject({ count: 80, share: 0.4, change: 1 });
    expect(rows[1].change).toBeNull(); // only 5 the period before
  });
});
