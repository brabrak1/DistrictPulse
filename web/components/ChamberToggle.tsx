"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CHAMBERS, CHAMBER_LABEL, type ChamberKey } from "@/lib/districts";
import { useChamber } from "./ChamberContext";
import styles from "./ChamberToggle.module.css";

export function ChamberToggle() {
  const { chamber, selected, setHomeChamber } = useChamber();
  const router = useRouter();
  const [, startTransition] = useTransition();

  function choose(next: ChamberKey) {
    if (next === chamber) return;
    setHomeChamber(next);
    if (selected) {
      // Jump to the district in the other chamber that overlaps this one most.
      const target = selected.overlaps?.[next];
      startTransition(() => router.push(target ? `/district/${target}` : "/explore"));
    }
  }

  return (
    <div className={styles.toggle} role="group" aria-label="District type">
      {CHAMBERS.map((c) => (
        <button
          key={c}
          type="button"
          className={styles.option}
          aria-pressed={c === chamber}
          onClick={() => choose(c)}
        >
          {CHAMBER_LABEL[c]}
        </button>
      ))}
    </div>
  );
}
