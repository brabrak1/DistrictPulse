"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { findCity } from "@/lib/city-index";
import { districtById, type ChamberKey } from "@/lib/districts";
import type { DistrictShares, DistrictsAt, LocateResult } from "@/lib/locate";
import { search } from "@/lib/search";
import { useChamber } from "./ChamberContext";
import styles from "./SearchBar.module.css";

const HELP =
  "Try a district (AD 52), a city or town (Pasadena), a ZIP code, a legislator's name, or a street address.";

const CHAMBERS: ChamberKey[] = ["sd", "ad", "ca"];
const CHAMBER_NAME: Record<ChamberKey, string> = {
  sd: "State Senate",
  ad: "Assembly",
  ca: "U.S. House",
};

interface AreaLink {
  id: string;
  label: string;
  /** Share of the area's residents, shown when under 100%. */
  share?: number;
}

interface Area {
  title: string;
  /** City page, for the six big cities. */
  cityHref?: string;
  rows: { chamber: ChamberKey; links: AreaLink[] }[];
}

type Panel =
  | { kind: "message"; text: string }
  | { kind: "areas"; intro?: string; areas: Area[]; note?: string }
  | { kind: "members"; links: { id: string; label: string }[] };

function districtLabel(id: string): string {
  const d = districtById[id];
  return d ? `${d.name} (${d.label})` : id;
}

function shortDistrict(id: string): string {
  return districtById[id]?.label ?? id;
}

function areaFromShares(
  title: string,
  shares: DistrictShares,
  cityHref?: string,
): Area {
  return {
    title,
    cityHref,
    rows: CHAMBERS.filter((ch) => shares[ch]?.length).map((ch) => ({
      chamber: ch,
      links: shares[ch]!.map(([id, share]) => ({
        id,
        label: shortDistrict(id),
        share,
      })),
    })),
  };
}

function areaFromAddress(address: string, at: DistrictsAt): Area {
  return {
    title: address,
    rows: CHAMBERS.filter((ch) => at[ch]).map((ch) => ({
      chamber: ch,
      links: [{ id: at[ch]!, label: shortDistrict(at[ch]!) }],
    })),
  };
}

const PLACE_KIND: Record<string, string> = {
  city: "city",
  town: "town",
  CDP: "community",
};

function pct(v: number): string {
  return v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`;
}

export function SearchBar() {
  const router = useRouter();
  const { chamber } = useChamber();
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [looking, setLooking] = useState(false);
  const [navigating, startTransition] = useTransition();
  const abortRef = useRef<AbortController | null>(null);
  const inputId = useId();
  const panelId = useId();
  const pending = looking || navigating;

  function go(href: string) {
    setPanel(null);
    startTransition(() => router.push(href));
  }

  async function lookup(q: string) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLooking(true);
    setPanel(null);
    try {
      const res = await fetch(`/api/locate?${new URLSearchParams({ q })}`, {
        signal: ctrl.signal,
      });
      const r = (await res.json()) as LocateResult;
      switch (r.kind) {
        case "members":
          if (r.matches.length === 1) return go(`/district/${r.matches[0].id}`);
          setPanel({
            kind: "members",
            links: r.matches.map((m) => ({
              id: m.id,
              label: `${m.name}${m.status === "elect" ? " (elect)" : ""}, ${districtLabel(m.id)}`,
            })),
          });
          return;
        case "found":
          if (r.matches.length === 1) {
            setPanel({
              kind: "areas",
              areas: [
                areaFromAddress(
                  r.matches[0].matchedAddress,
                  r.matches[0].districts,
                ),
              ],
              note: "Matched by the U.S. Census Geocoder. Check it's the address you meant.",
            });
          } else {
            setPanel({
              kind: "areas",
              intro: `That address is in ${r.matches.length} places. Pick yours, or add the city or ZIP code:`,
              areas: r.matches.map((m) =>
                areaFromAddress(m.matchedAddress, m.districts),
              ),
              note: "Addresses matched by the U.S. Census Geocoder.",
            });
          }
          return;
        case "place":
          setPanel({
            kind: "areas",
            intro:
              r.matches.length > 1
                ? `More than one place is called ${r.matches[0].name}:`
                : undefined,
            areas: r.matches.map((p) => {
              const city = findCity(p.name);
              return areaFromShares(
                `${p.name} (${PLACE_KIND[p.kind] ?? p.kind})`,
                p.districts,
                city && p.kind === "city" ? `/city/${city.slug}` : undefined,
              );
            }),
            note: "Percentages are each district's share of the residents (2020 Census).",
          });
          return;
        case "zip":
          setPanel({
            kind: "areas",
            areas: [areaFromShares(`ZIP code ${r.zip}`, r.districts)],
            note: "ZIP codes often cross district lines. Percentages are each district's share of the ZIP's residents (2020 Census). Search the full address to be sure.",
          });
          return;
        case "outside-ca":
          setPanel({
            kind: "message",
            text: `Found ${r.matchedAddress}, which isn't in California.`,
          });
          return;
        case "unavailable":
          setPanel({
            kind: "message",
            text: "The Census address service isn't answering right now. Try again in a minute, or search by district number.",
          });
          return;
        default:
          setPanel({
            kind: "message",
            text: /\d/.test(q)
              ? `The Census address service couldn't find “${q}”. Check the street number and spelling, and add the city or ZIP code.`
              : `Nothing found for “${q}”. ${HELP}`,
          });
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setPanel({
        kind: "message",
        text: "Search couldn't reach the server. Check your connection and try again.",
      });
    } finally {
      if (abortRef.current === ctrl) setLooking(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const result = search(query, chamber);
    switch (result.kind) {
      case "empty":
        setPanel({ kind: "message", text: HELP });
        return;
      case "district":
        return go(`/district/${result.district.id}`);
      case "city":
        return go(`/city/${result.city.slug}`);
      case "no-such-district":
        setPanel({
          kind: "message",
          text: `${result.label} doesn't exist. This chamber has districts 1 to ${result.max}.`,
        });
        return;
      case "lookup":
        void lookup(result.query);
        return;
    }
  }

  return (
    <form className={styles.form} role="search" onSubmit={onSubmit}>
      <label htmlFor={inputId} className="visually-hidden">
        Search by district, city, legislator or address
      </label>
      <div className={styles.row}>
        <input
          id={inputId}
          className={styles.input}
          type="search"
          placeholder="District, city, legislator or address"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (panel) setPanel(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && panel) setPanel(null);
          }}
          aria-describedby={panel ? panelId : undefined}
        />
        <button
          className={styles.button}
          type="submit"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? (
            <span className={styles.spinner} aria-hidden="true" />
          ) : null}
          <span>{pending ? "Searching" : "Search"}</span>
        </button>
      </div>
      <div
        id={panelId}
        className={styles.message}
        role="status"
        aria-live="polite"
      >
        {panel?.kind === "message" ? <p>{panel.text}</p> : null}
        {panel?.kind === "areas" ? (
          <>
            {panel.intro ? <p>{panel.intro}</p> : null}
            {panel.areas.map((a) => (
              <div key={a.title} className={styles.area}>
                <p className={styles.matched}>
                  {a.title}
                  {a.cityHref ? (
                    <>
                      {" · "}
                      <Link href={a.cityHref} onClick={() => setPanel(null)}>
                        City page
                      </Link>
                    </>
                  ) : null}
                </p>
                <dl className={styles.rows}>
                  {a.rows.map((row) => (
                    <div key={row.chamber} className={styles.row2}>
                      <dt>{CHAMBER_NAME[row.chamber]}</dt>
                      <dd>
                        {row.links.map((l, i) => (
                          <span key={l.id}>
                            {i > 0 ? ", " : null}
                            <Link
                              href={`/district/${l.id}`}
                              onClick={() => setPanel(null)}
                              aria-label={districtLabel(l.id)}
                            >
                              {l.label}
                            </Link>
                            {l.share != null && l.share < 0.995
                              ? ` (${pct(l.share)})`
                              : null}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            {panel.note ? <p className={styles.note}>{panel.note}</p> : null}
          </>
        ) : null}
        {panel?.kind === "members" ? (
          <>
            <p>Legislators matching “{query.trim()}”:</p>
            <ul className={styles.results}>
              {panel.links.map((l) => (
                <li key={l.id}>
                  <Link
                    href={`/district/${l.id}`}
                    onClick={() => setPanel(null)}
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </form>
  );
}
