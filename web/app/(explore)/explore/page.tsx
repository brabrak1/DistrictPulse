import type { Metadata } from "next";
import { DistrictDirectory } from "@/components/DistrictDirectory";

export const metadata: Metadata = {
  title: "Pick a district",
  description:
    "Map of every California State Senate, Assembly and U.S. House district. Search by number or pick one on the map.",
};

export default function Explore() {
  return (
    <>
      <section className="card">
        <h1 className="page-title">Pick a district</h1>
        <p className="secondary" style={{ marginTop: 8 }}>
          Search by district number above, click a district on the map, or choose one below. Use
          the Senate, Assembly and U.S. House buttons to switch district type.
        </p>
      </section>
      <DistrictDirectory />
    </>
  );
}
