/** Find legislators by name (server side: the roster is too big to ship to every page). */
import { normalizeName } from "./city-index";
import { stripTitle } from "./query";

export interface MemberMatch {
  id: string;
  name: string;
  status: "serving" | "elect" | "vacant";
}

const words = (s: string) =>
  s
    .split(/[\s\-]+/)
    .map(normalizeName)
    .filter(Boolean);

/**
 * Members whose name contains every typed word as the start of one of its
 * words: "wiener", "scott wie", "Sanchez", "Senator Wiener" (titles and
 * accents ignored). At most `limit`.
 */
export function findMembers(
  query: string,
  members: Record<
    string,
    { name: string | null; status: MemberMatch["status"] }
  >,
  limit = 6,
): MemberMatch[] {
  const q = words(stripTitle(query));
  if (q.length === 0 || q.join("").length < 3 || /\d/.test(query)) return [];
  const out: MemberMatch[] = [];
  for (const [id, m] of Object.entries(members)) {
    if (!m.name) continue;
    const n = words(m.name);
    if (q.every((w) => n.some((nw) => nw.startsWith(w)))) {
      out.push({ id, name: m.name, status: m.status });
    }
  }
  const order = { sd: 0, ad: 1, ca: 2 } as Record<string, number>;
  out.sort(
    (a, b) =>
      order[a.id.slice(0, 2)] - order[b.id.slice(0, 2)] ||
      a.name.localeCompare(b.name),
  );
  return out.slice(0, limit);
}
