import Link from "next/link";
import { ChamberToggle } from "./ChamberToggle";
import { SearchBar } from "./SearchBar";
import styles from "./Header.module.css";

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          {/* Decorative: the wordmark carries the name. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ca-flag.svg" alt="" width={36} height={24} className={styles.flag} />
          <span className={styles.wordmark}>District Pulse</span>
        </Link>
        <div className={styles.search}>
          <SearchBar />
        </div>
        <div className={styles.toggle}>
          <ChamberToggle />
        </div>
      </div>
    </header>
  );
}
