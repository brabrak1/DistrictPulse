import Link from "next/link";
import { Brand } from "./Brand";
import styles from "./SimpleHeader.module.css";

/** Header for pages outside the map explorer: brand plus a way into the map. */
export function SimpleHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Brand />
        <Link href="/explore" className="button button-secondary">
          Open the map
        </Link>
      </div>
    </header>
  );
}
