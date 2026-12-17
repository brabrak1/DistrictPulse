import { describe, expect, it } from "vitest";
import { compareWithDistrict, zipBox } from "./zip-box";

describe("ZIP code compared with its district", () => {
  it("uses points for rates", () => {
    expect(compareWithDistrict("unemployment", 0.052, 0.045, "AD 52")).toBe(
      "0.7 points higher than AD 52 overall (4.5%)",
    );
    expect(compareWithDistrict("poverty", 0.148, 0.146, "AD 52")).toBe(
      "About the same as AD 52 overall (14.6%)",
    );
  });

  it("uses percent for dollars", () => {
    expect(compareWithDistrict("rent", 2051, 2617, "AD 52")).toBe(
      "22% lower than AD 52 overall ($2,617)",
    );
    expect(compareWithDistrict("income", 85000, 84656, "AD 52")).toBe(
      "About the same as AD 52 overall ($84,656)",
    );
  });

  it("says faster or slower for 311 days", () => {
    expect(compareWithDistrict("response311", 4.1, 2.7, "AD 52")).toBe(
      "1.4 days slower than AD 52 overall (2.7 days)",
    );
    expect(compareWithDistrict("response311", 2.6, 2.7, "AD 52")).toMatch(
      /^About the same/,
    );
  });
});

describe("ZIP code stat box", () => {
  const figures = { rent: 2732, rentChange: 0.024, unemployment: 0.046 };

  it("shows the ZIP's own figure and source", () => {
    const box = zipBox(
      "unemployment",
      "Unemployment rate",
      figures,
      "90042",
      "AD 52",
      0.045,
      "EDD estimate.",
    );
    expect(box).toMatchObject({
      value: "4.6%",
      source: "EDD estimate.",
      comparison: "About the same as AD 52 overall (4.5%)",
    });
    expect(box.change).toBeUndefined();
  });

  it("gives rent its year-over-year change", () => {
    const box = zipBox(
      "rent",
      "Typical monthly rent",
      figures,
      "90042",
      "AD 52",
      2617,
      "Zillow.",
    );
    expect(box.change).toMatchObject({
      direction: "up",
      amount: "2.4%",
      status: "worsening",
    });
  });

  it("says when a ZIP has no figure", () => {
    const box = zipBox(
      "poverty",
      "Poverty rate",
      figures,
      "90042",
      "AD 52",
      0.146,
      "ACS.",
    );
    expect(box.value).toBe("No data");
    expect(box.comparison).toBe("No poverty rate figure for ZIP code 90042.");
  });
});
