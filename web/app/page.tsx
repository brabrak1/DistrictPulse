import { DistrictDirectory } from "@/components/DistrictDirectory";

export default function Home() {
  return (
    <>
      <section className="card">
        <h1 className="page-title">How is your district doing?</h1>
        <p className="secondary" style={{ marginTop: 8 }}>
          Search for a California State Senate, Assembly or U.S. House district, or pick one on the
          map. Coverage starts with Los Angeles County, the nine Bay Area counties and Sacramento
          County.
        </p>
      </section>
      <DistrictDirectory />
    </>
  );
}
