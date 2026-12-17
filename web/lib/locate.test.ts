import { describe, expect, it } from "vitest";
import {
  districtsAt,
  inShape,
  type LookupFile,
  type LookupShape,
} from "./locate";
import { findMembers } from "./member-search";

// A 10x10 square with a 2x2 hole in the middle.
const square: LookupShape = {
  id: "ad-1",
  bbox: [0, 0, 10, 10],
  polygons: [
    [
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
      [
        [4, 4],
        [6, 4],
        [6, 6],
        [4, 6],
        [4, 4],
      ],
    ],
  ],
};

describe("inShape", () => {
  it("finds points inside, outside and in holes", () => {
    expect(inShape(1, 1, square)).toBe(true);
    expect(inShape(11, 1, square)).toBe(false);
    expect(inShape(5, 5, square)).toBe(false);
  });

  it("handles multipart shapes", () => {
    const two: LookupShape = {
      ...square,
      bbox: [0, 0, 30, 10],
      polygons: [
        square.polygons[0],
        [
          [
            [20, 0],
            [30, 0],
            [30, 10],
            [20, 10],
            [20, 0],
          ],
        ],
      ],
    };
    expect(inShape(25, 5, two)).toBe(true);
    expect(inShape(15, 5, two)).toBe(false);
  });
});

describe("districtsAt", () => {
  it("returns the district of each chamber containing the point", () => {
    const lookup: LookupFile = {
      sd: [{ ...square, id: "sd-2" }],
      ad: [square],
      ca: [],
    };
    expect(districtsAt(1, 1, lookup)).toEqual({ sd: "sd-2", ad: "ad-1" });
    expect(districtsAt(50, 50, lookup)).toEqual({});
  });
});

describe("findMembers", () => {
  const members = {
    "sd-11": { name: "Scott Wiener", status: "serving" as const },
    "ca-11": { name: "Scott Wiener", status: "elect" as const },
    "ca-41": { name: "Linda Sánchez", status: "elect" as const },
    "ad-32": { name: null, status: "vacant" as const },
  };

  it("matches word starts, ignoring case and accents", () => {
    expect(findMembers("wiener", members).map((m) => m.id)).toEqual([
      "sd-11",
      "ca-11",
    ]);
    expect(findMembers("scott wie", members)).toHaveLength(2);
    expect(findMembers("sanchez", members)).toEqual([
      { id: "ca-41", name: "Linda Sánchez", status: "elect" },
    ]);
  });

  it("ignores short queries, addresses and non-matches", () => {
    expect(findMembers("sc", members)).toEqual([]);
    expect(findMembers("123 Wiener St", members)).toEqual([]);
    expect(findMembers("ottwie", members)).toEqual([]);
  });
});
