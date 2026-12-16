import Link from "next/link";
import { districtIndex } from "@/lib/districts";
import { formatDate } from "@/lib/format";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div>
          <h2 className="label">Data sources</h2>
          <p className={styles.text}>
            District and county boundaries: U.S. Census Bureau, TIGER/Line Shapefiles 2026. State
            Senate and Assembly districts are the 2021 California Citizens Redistricting Commission
            maps. U.S. House districts are the 2026 map adopted by Proposition 50.
          </p>
          <p className={styles.text}>Boundaries as of {formatDate(districtIndex.generated)}.</p>
        </div>
        <nav aria-label="Footer">
          <ul className={styles.links}>
            <li>
              <Link href="/methodology">Methodology</Link>
            </li>
            <li>
              <Link href="/methodology#sources">Sources</Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
