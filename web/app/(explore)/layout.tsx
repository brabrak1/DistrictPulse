import { ChamberProvider } from "@/components/ChamberContext";
import { DistrictViewProvider } from "@/components/DistrictView";
import { Header } from "@/components/Header";
import { MapCard } from "@/components/MapCard";
import styles from "./layout.module.css";

/** Map explorer: header with search and chamber toggle, a persistent map, and the page on the right. */
export default function ExploreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ChamberProvider>
      <DistrictViewProvider>
        {/* One wrapper, so navigation into this layout scrolls to the header, not past it. */}
        <div className={styles.shell}>
          <Header />
          <div className={styles.page}>
            <div className={styles.mapColumn}>
              <MapCard />
            </div>
            <main id="main" className={styles.content}>
              {children}
            </main>
          </div>
        </div>
      </DistrictViewProvider>
    </ChamberProvider>
  );
}
