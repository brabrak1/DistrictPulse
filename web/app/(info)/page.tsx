import type { Metadata } from "next";
import Link from "next/link";
import { districts } from "@/lib/districts";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: { absolute: "District Pulse: how California districts are doing" },
};

const covered = districts.filter((d) => d.inScope).length;

const FEATURES = [
  {
    title: "Find any district",
    status: "Available now",
    available: true,
    body: "Open any of California's 40 Senate, 80 Assembly and 52 U.S. House districts from the map, or search by district (AD 52, SD 26, CA-34), legislator, street address or big city. Each district shows who represents it, with office contacts.",
  },
  {
    title: "See how it's doing",
    status: "Available now",
    available: true,
    body: "Key numbers for each district, each with a plain comparison to the state or to other districts: unemployment, rent, 311 response time, home insurance non-renewals, housing permits, poverty and income, with trend charts.",
  },
  {
    title: "Read what's changing",
    status: "Available now",
    available: true,
    body: "A short written report on what moved recently, such as a spike in 311 requests or rents rising faster than elsewhere.",
  },
  {
    title: "See projects funded there",
    status: "Available now",
    available: true,
    body: "State budget projects in each Senate and Assembly district since 2017, and federal earmarks in each U.S. House district since 2022, with the member of Congress who requested each.",
  },
];

export default function Welcome() {
  return (
    <>
      <section
        className={`card ${styles.hero}`}
        aria-labelledby="welcome-title"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/ca-flag.svg"
          alt="Flag of California"
          width={120}
          height={80}
          className={styles.flag}
        />
        <p className="label">California legislative districts</p>
        <h1 id="welcome-title" className="page-title">
          How is your district doing?
        </h1>
        <p className={styles.lede}>
          District Pulse gives a one-page snapshot of any California State
          Senate, Assembly or U.S. House district: a map, key numbers and
          plain-language notes on what&apos;s changing. It&apos;s built for
          district office staff and open to everyone.
        </p>
        <div className={styles.actions}>
          <Link href="/explore" className="button button-large">
            Click to begin
          </Link>
          <Link href="/methodology" className={styles.secondaryLink}>
            How it works
          </Link>
        </div>
      </section>

      <section aria-labelledby="features-heading">
        <h2 id="features-heading" className="visually-hidden">
          What you can do
        </h2>
        <ul className={styles.features}>
          {FEATURES.map((f) => (
            <li key={f.title} className={`card ${styles.feature}`}>
              <span
                className={f.available ? styles.statusOn : styles.statusOff}
              >
                {f.status}
              </span>
              <h3 className="section-heading">{f.title}</h3>
              <p className="small secondary">{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section
        className={`card ${styles.coverage}`}
        aria-labelledby="coverage-heading"
      >
        <h2 id="coverage-heading" className="section-heading">
          Where data comes first
        </h2>
        <p className="secondary">
          The first release covers Los Angeles County, the nine Bay Area
          counties (Alameda, Contra Costa, Marin, Napa, San Francisco, San
          Mateo, Santa Clara, Solano and Sonoma) and Sacramento County:{" "}
          {covered} districts in all. Every other district can still be opened
          on the map and shows statewide figures (unemployment, rent, poverty
          and income), with &ldquo;No data yet&rdquo; for local data until
          coverage expands.
        </p>
      </section>
    </>
  );
}
