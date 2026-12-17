import type { District } from "@/lib/districts";

/** Placeholder until the federal Community Project Funding loader lands. */
export function FederalProjects({ district }: { district: District }) {
  return (
    <section className="card" aria-labelledby="federal-soon">
      <h2 id="federal-soon" className="section-heading">
        Coming soon
      </h2>
      <p>
        Federal projects for {district.label}, with the member of Congress who
        requested each, are being added. State budget projects are on each
        Senate and Assembly district&apos;s page now.
      </p>
    </section>
  );
}
