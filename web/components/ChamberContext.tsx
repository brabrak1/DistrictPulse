"use client";

import { useParams } from "next/navigation";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { districtById, type ChamberKey, type District } from "@/lib/districts";

interface ChamberState {
  /** Chamber shown on the map: the selected district's, or the user's pick on the home page. */
  chamber: ChamberKey;
  setHomeChamber: (c: ChamberKey) => void;
  selected: District | null;
}

const Ctx = createContext<ChamberState | null>(null);

export function ChamberProvider({ children }: { children: ReactNode }) {
  const params = useParams<{ id?: string }>();
  const [homeChamber, setHomeChamber] = useState<ChamberKey>("ad");
  const selected = (params?.id && districtById[params.id]) || null;

  const value = useMemo<ChamberState>(
    () => ({ chamber: selected?.chamber ?? homeChamber, setHomeChamber, selected }),
    [selected, homeChamber],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChamber(): ChamberState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useChamber must be used inside ChamberProvider");
  return v;
}
