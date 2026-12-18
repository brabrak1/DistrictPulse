import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DistrictTabs } from "@/components/DistrictTabs";
import { FederalProjects } from "@/components/FederalProjects";
import { StateProjects } from "@/components/StateProjects";
import { CHAMBER_LABEL, districtById, districts } from "@/lib/districts";
import { formatDate } from "@/lib/format";
import { memberFor, TITLE } from "@/lib/legislators";
import {
  federalProjectsFor,
  formatDollars,
  projects,
  stateProjectsFor,
  total,
} from "@/lib/projects";
import styles from "./page.module.css";

export function generateStaticParams() {
  return districts.map((d) => ({ id: d.id }));
}

export async function generateMetadata({
  params,
}: PageProps<"/district/[id]/projects">): Promise<Metadata> {
  const { id } = await params;
  const d = districtById[id];
  if (!d) return { title: "District not found" };
  if (d.chamber === "ca") {
    const list = federalProjectsFor(d.id).inDistrict;
    return {
      title: `Federal projects in ${d.name} (${d.label})`,
      description: `${list.length} Community Project Funding awards in ${d.name}, worth ${formatDollars(total(list))}, with the member of Congress who requested each.`,
    };
  }
  const g = stateProjectsFor(d.id, d.chamber);
  return {
    title: `State projects in ${d.name} (${d.label})`,
    description: `${g.inDistrict.length} state budget projects in places inside ${d.name} since the Budget Act of ${projects.state.firstYear}, worth ${formatDollars(total(g.inDistrict))}, plus projects in cities and counties it shares.`,
  };
}

export default function ProjectsPage({
  params,
}: PageProps<"/district/[id]/projects">) {
  return (
    <Suspense fallback={<ProjectsSkeleton />}>
      <ProjectsContent params={params} />
    </Suspense>
  );
}

function ProjectsSkeleton() {
  return (
    <section className="card" aria-busy="true" aria-label="Loading projects">
      <div className={`skeleton ${styles.skelLabel}`} />
      <div className={`skeleton ${styles.skelTitle}`} />
      <div className={`skeleton ${styles.skelRow}`} />
      <div className={`skeleton ${styles.skelRow}`} />
    </section>
  );
}

async function ProjectsContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = districtById[id];
  if (!d) notFound();
  const m = memberFor(d.id);
  const who =
    m?.name && m.status !== "vacant"
      ? `${TITLE[d.chamber]}${m.status === "elect" ? "-elect" : ""} ${m.name}`
      : null;
  return (
    <>
      <DistrictTabs id={d.id} chamber={d.chamber} current="projects" />
      <section className="card" aria-labelledby="projects-title">
        <p className="label">{CHAMBER_LABEL[d.chamber]}</p>
        <h1 id="projects-title" className={`page-title ${styles.title}`}>
          {d.chamber === "ca" ? "Federal projects" : "State projects"} in{" "}
          {d.name}
        </h1>
        {who ? (
          <p className={`secondary ${styles.who}`}>
            {d.label}: {who}
          </p>
        ) : null}
        {d.chamber === "ca" ? (
          <p className={styles.intro}>
            Community Project Funding: money Congress set aside for specific
            local projects at a House member&apos;s request, in the laws for
            fiscal years {projects.federal?.years[0]} through{" "}
            {projects.federal?.years.at(-1)}. Each project shows the member of
            Congress who asked for it, and the district they held then.
          </p>
        ) : (
          <p className={styles.intro}>
            Money the state budget set aside for named local projects, like a
            park renovation or a community center, from the Budget Act of{" "}
            {projects.state.firstYear} through {projects.state.lastYear}. Bills
            don&apos;t say which legislator asked for a project, so none is
            credited here.
          </p>
        )}
      </section>

      {d.chamber === "ca" ? (
        <FederalProjects district={d} />
      ) : (
        <StateProjects district={d} />
      )}

      <p className={`small secondary ${styles.footnote}`}>
        {d.chamber === "ca" && projects.federal ? (
          <>
            Source: {projects.federal.source}. Data as of{" "}
            {formatDate(projects.federal.asOf)}.{" "}
          </>
        ) : (
          <>
            Source: {projects.state.source}. Amounts are as last amended, through
            bills chaptered {formatDate(projects.state.asOf)}.{" "}
          </>
        )}
        <Link href="/methodology#projects">How projects are found and placed</Link>
      </p>
    </>
  );
}
