import type { Metadata } from "next";
import Link from "next/link";
import { DistrictDirectory } from "@/components/DistrictDirectory";
import { CITY_INDEX } from "@/lib/city-index";

export const metadata: Metadata = {
  title: "Pick a district",
  description:
    "Map of every California State Senate, Assembly and U.S. House district. Search by district, city, legislator or address, or pick one on the map.",
};

export default function Explore() {
  return (
    <>
      <section className="card">
        <h1 className="page-title">Pick a district</h1>
        <p className="secondary" style={{ marginTop: 8 }}>
          Search above by district, city, legislator or street address, click a
          district on the map, or choose one below. Use the Senate, Assembly and
          U.S. House buttons to switch district type.
        </p>
        <h2 className="label" style={{ marginTop: 24 }}>
          Big cities
        </h2>
        <ul className="inline-links" style={{ marginTop: 8 }}>
          {CITY_INDEX.map((c) => (
            <li key={c.slug}>
              <Link href={`/city/${c.slug}`}>{c.name}</Link>
            </li>
          ))}
        </ul>
      </section>
      <DistrictDirectory />
    </>
  );
}
