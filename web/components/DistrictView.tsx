"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { MetricKey, ZipFigures } from "@/lib/metric-info";
import { useChamber } from "./ChamberContext";

export interface ViewZip {
  zip: string;
  share: number;
  figures: ZipFigures;
}

export interface Top311Row {
  category: string;
  count: number;
  share: number;
  /** Change vs the previous 14 days, as a share; null when too few to say. */
  change: number | null;
}

/** What the district page hands the map column. */
export interface DistrictViewData {
  districtId: string;
  districtLabel: string;
  zips: ViewZip[];
  breaks: Partial<Record<MetricKey, [number, number, number]>>;
  /** Metrics with a stat box, in box order (the map can shade these). */
  metrics: MetricKey[];
  /** The district's own figure for each metric, for the map legend. */
  districtValues: Partial<Record<MetricKey, number>>;
  top311: Top311Row[] | null;
  top311Note: string | null;
}

interface ViewState {
  metric: MetricKey;
  setMetric: (m: MetricKey) => void;
  zip: string | null;
  setZip: Dispatch<SetStateAction<string | null>>;
  data: DistrictViewData | null;
  setData: (d: DistrictViewData | null) => void;
}

const Ctx = createContext<ViewState | null>(null);

export function DistrictViewProvider({ children }: { children: ReactNode }) {
  const { selected } = useChamber();
  const [metric, setMetric] = useState<MetricKey>("unemployment");
  const [zip, setZip] = useState<string | null>(null);
  const [data, setData] = useState<DistrictViewData | null>(null);

  // A new district starts at "Whole district".
  const selectedId = selected?.id ?? null;
  const [lastId, setLastId] = useState(selectedId);
  if (lastId !== selectedId) {
    setLastId(selectedId);
    setZip(null);
  }

  const value = useMemo(
    () => ({ metric, setMetric, zip, setZip, data: data?.districtId === selectedId ? data : null, setData }),
    [metric, zip, data, selectedId],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDistrictView(): ViewState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDistrictView must be used inside DistrictViewProvider");
  return v;
}

/** Rendered by the district page: publishes its data to the map column. */
export function PublishDistrictView({ data }: { data: DistrictViewData }) {
  const { setData } = useDistrictView();
  useEffect(() => {
    setData(data);
  }, [data, setData]);
  return null;
}
