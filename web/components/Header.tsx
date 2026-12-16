import { Brand } from "./Brand";
import { ChamberToggle } from "./ChamberToggle";
import { SearchBar } from "./SearchBar";
import styles from "./Header.module.css";

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Brand />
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
