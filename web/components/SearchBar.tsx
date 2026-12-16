"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { search } from "@/lib/search";
import { useChamber } from "./ChamberContext";
import styles from "./SearchBar.module.css";

export function SearchBar() {
  const router = useRouter();
  const { chamber } = useChamber();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputId = useId();
  const messageId = useId();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const result = search(query, chamber);
    switch (result.kind) {
      case "empty":
        setMessage("Type a district, for example AD 52, SD 26 or CA-34.");
        return;
      case "district":
        setMessage(null);
        startTransition(() => router.push(`/district/${result.district.id}`));
        return;
      case "out-of-scope":
        setMessage(
          `${result.label} is outside current coverage. District Pulse covers districts in Los Angeles County, the Bay Area and Sacramento County.`,
        );
        return;
      case "no-such-district":
        setMessage(`${result.label} doesn't exist. This chamber has districts 1 to ${result.max}.`);
        return;
      case "unsupported":
        setMessage(
          "Search by district number for now, for example AD 52, SD 26 or CA-34. Search by city, legislator or address is coming.",
        );
        return;
    }
  }

  return (
    <form className={styles.form} role="search" onSubmit={onSubmit}>
      <label htmlFor={inputId} className="visually-hidden">
        Search for a district
      </label>
      <div className={styles.row}>
        <input
          id={inputId}
          className={styles.input}
          type="search"
          placeholder="AD 52, SD 26 or CA-34"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (message) setMessage(null);
          }}
          aria-describedby={message ? messageId : undefined}
          aria-invalid={message ? true : undefined}
        />
        <button className={styles.button} type="submit" disabled={pending} aria-busy={pending}>
          {pending ? <span className={styles.spinner} aria-hidden="true" /> : null}
          <span>{pending ? "Searching" : "Search"}</span>
        </button>
      </div>
      <p id={messageId} className={styles.message} role="status" aria-live="polite">
        {message}
      </p>
    </form>
  );
}
