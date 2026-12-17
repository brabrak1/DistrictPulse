import { describe, expect, it } from "vitest";
import type { AcsEntry } from "./acs";
import {
  incomeBox,
  points,
  povertyBox,
  rankPhrase,
  vsStatePhrase,
} from "./stats";

const release = {
  current: { year: 2024, label: "2020–2024", published: "2026-01-29" },
  previous: { year: 2023, label: "2019–2023", published: "2025-01-30" },
};

function entry(overrides: Partial<AcsEntry> = {}): AcsEntry {
  return {
    method: "published",
    population: { value: 500_000, moe: 5_000 },
    poverty_rate: {
      value: 0.182,
      moe: 0.011,
      previous: 0.19,
      change: -0.008,
      significant: false,
      status: "no-clear-change",
    },
    rent_burden_rate: { value: 0.55, moe: 0.02 },
    median_income: {
      value: 84_210,
      moe: 2_900,
      change: 2_310,
      significant: true,
      status: "improving",
      rank: 0.62,
    },
    ...overrides,
  };
}

const state = entry({
  poverty_rate: { value: 0.12, moe: 0.001 },
  median_income: { value: 96_334, moe: 300 },
});

describe("phrases", () => {
  it("formats points with singular and plural", () => {
    expect(points(0.01)).toBe("1.0 point");
    expect(points(-0.041)).toBe("4.1 points");
  });

  it("compares a rate with the state", () => {
    expect(vsStatePhrase(0.161, 0.12)).toBe(
      "4.1 points above the California average (12.0%)",
    );
    expect(vsStatePhrase(0.09, 0.12)).toBe(
      "3.0 points below the California average (12.0%)",
    );
    expect(vsStatePhrase(0.122, 0.12)).toBe(
      "About the same as the California average (12.0%)",
    );
  });

  it("ranks against other districts in plain words", () => {
    expect(rankPhrase(0.7, "ad")).toBe("Higher than 70% of Assembly districts");
    expect(rankPhrase(0.2, "sd")).toBe("Lower than 80% of Senate districts");
  });
});

describe("poverty box", () => {
  it("shows value, change, comparison and source", () => {
    const box = povertyBox(entry(), state, release)!;
    expect(box.value).toBe("18.2%");
    expect(box.change).toMatchObject({
      direction: "down",
      amount: "0.8 points",
      status: "no-clear-change",
    });
    expect(box.comparison).toBe(
      "6.2 points above the California average (12.0%)",
    );
    expect(box.source).toBe("Census ACS 2020–2024 · ±1.1 points");
  });

  it("treats a change that rounds to 0.0 points as no change", () => {
    const e = entry();
    e.poverty_rate = { ...e.poverty_rate, change: 0.0003 };
    expect(povertyBox(e, state, release)!.change?.direction).toBe("flat");
  });

  it("notes crosswalk estimates", () => {
    const box = povertyBox(entry({ method: "crosswalk" }), state, release)!;
    expect(box.source).toContain("estimated from block groups");
  });
});

describe("income box", () => {
  it("shows an inflation-adjusted change and a rank", () => {
    const box = incomeBox(entry(), state, "ad", release)!;
    expect(box.value).toBe("$84,210");
    expect(box.change).toMatchObject({
      direction: "up",
      amount: "$2,310",
      status: "improving",
    });
    expect(box.change?.since).toContain("after inflation");
    expect(box.comparison).toBe(
      "Higher than 62% of Assembly districts. California: $96,334",
    );
  });

  it("shows top-coded incomes as a floor", () => {
    const box = incomeBox(
      entry({ median_income: { value: 250_001, moe: null } }),
      state,
      "ad",
      release,
    )!;
    expect(box.value).toBe("$250,000+");
  });
});

import { rentBox, unemploymentBox } from "./stats";
import { joinSeries, monthLabel, monthRange } from "./trends";

const jobless = {
  value: 0.0451,
  month: "2026-10",
  laborForce: 260400,
  changeFrom: "2025-09",
  changeTo: "2026-09",
  change: -0.0144,
  status: "improving" as const,
  rank: 0.7,
  series: [],
};
const caJobless = { ...jobless, value: 0.0489, rank: undefined };

describe("unemployment box", () => {
  it("shows the rate, the year-over-year change and a rank", () => {
    const box = unemploymentBox(jobless, caJobless, "ad", true);
    expect(box.value).toBe("4.5%");
    expect(box.change).toMatchObject({
      direction: "down",
      amount: "1.4 points",
      status: "improving",
    });
    expect(box.change?.since).toBe("from Sept. 2025 to Sept. 2026");
    expect(box.comparison).toBe(
      "Higher than 70% of Assembly districts. California: 4.9%",
    );
  });

  it("explains when the change can't use the latest month", () => {
    const box = unemploymentBox(jobless, caJobless, "ad", true);
    expect(box.source).toContain("October 2026 (preliminary)");
    expect(box.source).toContain(
      "no figure for Oct. 2025, so the change uses Sept. 2026",
    );
  });

  it("says nothing extra when the latest month has a year-earlier figure", () => {
    const box = unemploymentBox(
      { ...jobless, changeFrom: "2025-10", changeTo: "2026-10" },
      caJobless,
      "ad",
      false,
    );
    expect(box.source).toBe(
      "California EDD, October 2026 · not seasonally adjusted",
    );
  });
});

describe("rent box", () => {
  const rent = {
    value: 2617,
    month: "2026-11",
    change: 0.0133,
    coverage: 0.998,
    rank: 0.3,
  };
  const caRent = { value: 2840, coverage: 1 };

  it("treats rising rent as worsening and cites Zillow", () => {
    const box = rentBox(rent, caRent, "ad")!;
    expect(box.value).toBe("$2,617");
    expect(box.change).toMatchObject({
      direction: "up",
      amount: "1.3%",
      status: "worsening",
    });
    expect(box.change?.since).toBe("from Nov. 2025 to Nov. 2026");
    expect(box.source).toContain("Data Provided by Zillow Group.");
    expect(box.comparison).toBe(
      "Lower than 70% of Assembly districts. California: $2,840",
    );
  });

  it("calls changes under 1% little change and notes partial coverage", () => {
    const box = rentBox(
      { ...rent, change: 0.004, coverage: 0.585 },
      caRent,
      "ad",
    )!;
    expect(box.change?.status).toBe("no-clear-change");
    expect(box.source).toContain("hold 59% of this district");
  });

  it("is hidden without enough coverage", () => {
    expect(rentBox({ value: null, coverage: 0.2 }, caRent, "ad")).toBeNull();
  });
});

describe("trend helpers", () => {
  it("labels months", () => {
    expect(monthLabel("2026-10")).toBe("October 2026");
    expect(monthLabel("2025-09", true)).toBe("Sept. 2025");
  });

  it("fills every month and leaves gaps as null", () => {
    expect(monthRange("2025-11", "2026-02")).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    const rows = joinSeries(
      [
        ["2025-09", 0.05],
        ["2025-11", 0.06],
      ],
      [
        ["2025-09", 0.04],
        ["2025-11", 0.05],
      ],
    );
    expect(rows.map((r) => r.month)).toEqual(["2025-09", "2025-10", "2025-11"]);
    expect(rows[1]).toEqual({ month: "2025-10", district: null, state: null });
  });
});
