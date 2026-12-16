import type { Metadata } from "next";
import { Inter, Public_Sans } from "next/font/google";
import { ChamberProvider } from "@/components/ChamberContext";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { MapCard } from "@/components/MapCard";
import "./globals.css";
import styles from "./layout.module.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const publicSans = Public_Sans({ variable: "--font-public-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "District Pulse: how California districts are doing",
    template: "%s · District Pulse",
  },
  description:
    "Pick a California State Senate, Assembly or U.S. House district and see how it is doing: map, key numbers and plain-language notes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${publicSans.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <ChamberProvider>
          <Header />
          <div className={styles.page}>
            <div className={styles.mapColumn}>
              <MapCard />
            </div>
            <main id="main" className={styles.content}>
              {children}
            </main>
          </div>
        </ChamberProvider>
        <Footer />
      </body>
    </html>
  );
}
