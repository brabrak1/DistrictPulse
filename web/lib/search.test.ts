import { describe, expect, it } from "vitest";
import { parseDistrict, search } from "./search";

describe("parseDistrict", () => {
  it.each([
    ["AD 52", "ad", 52],
    ["ad52", "ad", 52],
    ["Assembly District 52", "ad", 52],
    ["asm 52", "ad", 52],
    ["SD 26", "sd", 26],
    ["Senate 26", "sd", 26],
    ["state senate district 26", "sd", 26],
    ["CA-34", "ca", 34],
    ["ca 34", "ca", 34],
    ["CD34", "ca", 34],
    ["Congressional District 34", "ca", 34],
    ["U.S. House 34", "ca", 34],
    ["House #34", "ca", 34],
  ])("%s -> %s %i", (q, chamber, number) => {
    expect(parseDistrict(q, "ad")).toEqual({ chamber, number });
  });

  it("uses the current chamber for a bare number", () => {
    expect(parseDistrict("26", "sd")).toEqual({ chamber: "sd", number: 26 });
    expect(parseDistrict("district 26", "ca")).toEqual({
      chamber: "ca",
      number: 26,
    });
  });

  it.each(["Oakland", "123 Main St, Los Angeles", "Gavin", "AD"])(
    "rejects %s",
    (q) => {
      expect(parseDistrict(q, "ad")).toBeNull();
    },
  );
});

describe("search", () => {
  it("finds an in-scope district", () => {
    const r = search("AD 52", "sd");
    expect(r.kind).toBe("district");
  });

  it("opens districts outside first-release coverage too", () => {
    // AD 1 is in far Northern California: it opens and shows "No data yet".
    const r = search("AD 1", "ad");
    expect(r.kind).toBe("district");
    expect(r.kind === "district" && r.district.inScope).toBe(false);
  });

  it("flags a district number that doesn't exist", () => {
    expect(search("SD 41", "ad")).toMatchObject({
      kind: "no-such-district",
      max: 40,
    });
  });

  it("opens a city page by name, with or without accents", () => {
    expect(search("San José", "ad")).toMatchObject({
      kind: "city",
      city: { slug: "san-jose" },
    });
    expect(search("city of oakland", "sd")).toMatchObject({
      kind: "city",
      city: { slug: "oakland" },
    });
    expect(search("Long Beach, CA", "sd")).toMatchObject({
      kind: "city",
      city: { slug: "long-beach" },
    });
    expect(search("SF", "sd")).toMatchObject({
      kind: "city",
      city: { slug: "san-francisco" },
    });
  });

  it("sends addresses and names to the server", () => {
    expect(search("123 Main St", "ad")).toEqual({
      kind: "lookup",
      query: "123 Main St",
    });
    expect(search("Wiener", "ad").kind).toBe("lookup");
  });
});
