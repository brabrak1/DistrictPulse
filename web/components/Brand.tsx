import Link from "next/link";
import styles from "./Brand.module.css";

/** California flag and "District Pulse" wordmark, linking to the welcome page. */
export function Brand() {
  return (
    <Link href="/" className={styles.brand}>
      {/* Decorative: the wordmark carries the name. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/ca-flag.svg" alt="" width={36} height={24} className={styles.flag} />
      <span className={styles.wordmark}>District Pulse</span>
    </Link>
  );
}
