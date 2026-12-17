import Link from "next/link";
import type { ChamberKey } from "@/lib/districts";
import styles from "./DistrictTabs.module.css";

/** Overview / Projects tabs at the top of a district page. Plain links, so each tab has its own address. */
export function DistrictTabs({
  id,
  chamber,
  current,
}: {
  id: string;
  chamber: ChamberKey;
  current: "overview" | "projects";
}) {
  const tabs = [
    { key: "overview", href: `/district/${id}`, label: "Overview" },
    {
      key: "projects",
      href: `/district/${id}/projects`,
      label: chamber === "ca" ? "Federal projects" : "State projects",
    },
  ] as const;
  return (
    <nav className={styles.tabs} aria-label="District pages">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          className={styles.tab}
          aria-current={t.key === current ? "page" : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
