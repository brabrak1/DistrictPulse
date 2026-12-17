import { describe, expect, it } from "vitest";
import { findMembers } from "./member-search";
import { placeKey, stripTitle, withState, zipFrom } from "./query";

describe("zipFrom", () => {
  it("reads 5-digit and ZIP+4 codes only", () => {
    expect(zipFrom("90814")).toBe("90814");
    expect(zipFrom(" 90814-1234 ")).toBe("90814");
    expect(zipFrom("9081")).toBeNull();
    expect(zipFrom("123 Main St 90814")).toBeNull();
  });
});

describe("placeKey", () => {
  it("drops the state and 'city of'", () => {
    expect(placeKey("Pasadena")).toBe("pasadena");
    expect(placeKey("pasadena, ca")).toBe("pasadena");
    expect(placeKey("City of La Cañada Flintridge, California")).toBe("lacanadaflintridge");
  });
});

describe("withState", () => {
  it("searches California when no state or ZIP is given", () => {
    expect(withState("1148 St Joseph Ave")).toBe("1148 St Joseph Ave, CA");
    expect(withState("1148 St Joseph Ave, Los Altos")).toBe("1148 St Joseph Ave, Los Altos, CA");
    expect(withState("1148 St Joseph Ave, ")).toBe("1148 St Joseph Ave, CA");
  });

  it("leaves addresses that already name a state or ZIP", () => {
    expect(withState("1 Main St, Fresno, CA")).toBe("1 Main St, Fresno, CA");
    expect(withState("1 Main St, Fresno, California")).toBe("1 Main St, Fresno, California");
    expect(withState("1 Main St, Fresno 93721")).toBe("1 Main St, Fresno 93721");
    expect(withState("1600 Pennsylvania Ave NW, Washington, DC")).toBe(
      "1600 Pennsylvania Ave NW, Washington, DC",
    );
    expect(withState("1 Main St, Reno, NV")).toBe("1 Main St, Reno, NV");
  });
});

describe("stripTitle", () => {
  it("drops a leading title", () => {
    expect(stripTitle("Senator Wiener")).toBe("Wiener");
    expect(stripTitle("State Sen. Wiener")).toBe("Wiener");
    expect(stripTitle("Asm. Haney")).toBe("Haney");
    expect(stripTitle("Assemblymember Haney")).toBe("Haney");
    expect(stripTitle("Rep. Lieu")).toBe("Lieu");
    expect(stripTitle("Congresswoman Waters")).toBe("Waters");
  });

  it("leaves plain names alone", () => {
    expect(stripTitle("Senna Smith")).toBe("Senna Smith");
    expect(stripTitle("Representative")).toBe("Representative");
  });

  it("lets name search find titled queries", () => {
    const members = { "ad-17": { name: "Matt Haney", status: "serving" as const } };
    expect(findMembers("Assemblymember Haney", members).map((m) => m.id)).toEqual(["ad-17"]);
  });
});
