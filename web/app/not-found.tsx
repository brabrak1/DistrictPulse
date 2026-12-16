import Link from "next/link";

export default function NotFound() {
  return (
    <section className="card">
      <h1 className="page-title">Page not found</h1>
      <p className="secondary" style={{ marginTop: 8 }}>
        That district or page isn&apos;t in District Pulse. Try searching for a district such as AD
        52, SD 26 or CA-34, or <Link href="/">go to the full map</Link>.
      </p>
    </section>
  );
}
