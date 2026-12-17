import type { Metadata } from "next";
import { Inter, Public_Sans } from "next/font/google";
import { Footer } from "@/components/Footer";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

// Absolute address for social preview images and links.
const SITE_URL =
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  openGraph: { siteName: "District Pulse", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image" },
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
        {children}
        <Footer />
      </body>
    </html>
  );
}
