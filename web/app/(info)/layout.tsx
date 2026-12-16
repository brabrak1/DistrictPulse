import { SimpleHeader } from "@/components/SimpleHeader";
import styles from "./layout.module.css";

/** Welcome and reference pages: simple header, single centered column, no map. */
export default function InfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SimpleHeader />
      <main id="main" className={styles.main}>
        {children}
      </main>
    </>
  );
}
