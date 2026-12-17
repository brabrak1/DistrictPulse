"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { districtById } from "@/lib/districts";
import type { LocateResult } from "@/lib/locate";
import { search } from "@/lib/search";
import { useChamber } from "./ChamberContext";
import styles from "./SearchBar.module.css";

const HELP =
  "Try a district (AD 52, SD 26, CA-34), a city (Oakland), a legislator's name or a street address with its city.";

type Panel =
  | { kind: "message"; text: string }
  | {
      kind: "address";
      matchedAddress: string;
      links: { id: string; label: string }[];
    }
  | { kind: "members"; links: { id: string; label: string }[] };

function districtLabel(id: string): string {
  const d = districtById[id];
  return d ? `${d.name} (${d.label})` : id;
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
          setPanel({
            kind: "address",
            matchedAddress: r.matchedAddress,
            links: (["sd", "ad", "ca"] as const)
              .map((ch) => r.districts[ch])
              .filter((id): id is string => !!id)
              .map((id) => ({ id, label: districtLabel(id) })),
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
            text: `Nothing found for “${q}”. ${HELP}`,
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
        {panel?.kind === "address" ? (
          <>
            <p>
              <span className={styles.matched}>{panel.matchedAddress}</span> is
              in:
            </p>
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
            <p className={styles.note}>
              Address matched by the U.S. Census Geocoder.
            </p>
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
