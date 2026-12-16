import Link from "next/link";
import { SimpleHeader } from "@/components/SimpleHeader";

export default function NotFound() {
  return (
    <>
      <SimpleHeader />
      <main id="main" style={{ width: "100%", maxWidth: 1040, margin: "0 auto", padding: "48px 16px 0" }}>
        <section className="card">
          <h1 className="page-title">Page not found</h1>
          <p className="secondary" style={{ marginTop: 8 }}>
            That district or page isn&apos;t in District Pulse. Try a district such as AD 52, SD 26
            or CA-34, or <Link href="/explore">open the full map</Link>.
          </p>
        </section>
      </main>
    </>
  );
}
