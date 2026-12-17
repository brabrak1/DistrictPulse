"use client";

import { useParams } from "next/navigation";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cityRefBySlug, type CityRef } from "@/lib/city-index";
import { districtById, type ChamberKey, type District } from "@/lib/districts";

interface ChamberState {
  /** Chamber shown on the map: the selected district's, or the user's pick on the home page. */
  chamber: ChamberKey;
  setHomeChamber: (c: ChamberKey) => void;
  selected: District | null;
  /** The city whose page is open, if any. */
  city: CityRef | null;
}

const Ctx = createContext<ChamberState | null>(null);

export function ChamberProvider({ children }: { children: ReactNode }) {
  const params = useParams<{ id?: string; slug?: string }>();
  const [homeChamber, setHomeChamber] = useState<ChamberKey>("ad");
  const selected = (params?.id && districtById[params.id]) || null;
  const city = (params?.slug && cityRefBySlug[params.slug]) || null;

  const value = useMemo<ChamberState>(
    () => ({
      chamber: selected?.chamber ?? homeChamber,
      setHomeChamber,
      selected,
      city,
    }),
    [selected, homeChamber, city],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChamber(): ChamberState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useChamber must be used inside ChamberProvider");
  return v;
}
