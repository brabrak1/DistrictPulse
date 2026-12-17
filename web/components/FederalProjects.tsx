import type { District } from "@/lib/districts";

/** Placeholder until the federal loader lands. */
export function FederalProjects({ district }: { district: District }) {
  return (
    <section className="card">
      <p>Federal projects for {district.label} are coming soon.</p>
    </section>
  );
}
