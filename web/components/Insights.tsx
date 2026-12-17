import Link from "next/link";
import type { Insight } from "@/lib/insights";
import { formatDate } from "@/lib/format";
import styles from "./Insights.module.css";

/** "What's happening": short sentences picked by fixed rules from the district's numbers. */
export function Insights({
  items,
  districtLabel,
  generated,
}: {
  items: Insight[];
  districtLabel: string;
  generated: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="card" aria-labelledby="insights-heading">
      <h2 id="insights-heading" className="section-heading">
        What&apos;s happening in {districtLabel}
      </h2>
      <ul className={styles.list}>
        {items.map((m) => (
          <li key={m.rule + m.text} className={styles.item}>
            <p className={styles.text}>{m.text}</p>
            <p className={`small secondary ${styles.source}`}>{m.source}</p>
          </li>
        ))}
      </ul>
      <p className={`small secondary ${styles.note}`}>
        Picked automatically from this district&apos;s numbers by fixed rules,
        largest changes first. Updated {formatDate(generated)}.{" "}
        <Link href="/methodology#insights">How these are chosen</Link>
      </p>
    </section>
  );
}
