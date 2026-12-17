"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, Map as MlMap, MapLayerMouseEvent } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CHAMBERS, CHAMBER_LABEL, coverageBbox, type ChamberKey } from "@/lib/districts";
import { bucket } from "@/lib/metric-info";
import { useChamber } from "./ChamberContext";
import { useDistrictView } from "./DistrictView";
import styles from "./DistrictMap.module.css";

// Free, no-key basemap (OpenFreeMap, OpenStreetMap data). See docs/sources.md.
const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
const SOURCE = "boundaries";
const ZIPS = "zips";

// Design-system colors (mirrors styles/tokens.css; MapLibre needs literal values).
const C = {
  text: "#16191f",
  accent: "#1f5fcc",
  highlight: "#e3edfc",
  map1: "#eef3fc",
  map2: "#cfdff8",
  map3: "#9dbdef",
  map4: "#6497e2",
  county: "#9aa1ad",
  // Districts with no data yet: neutral gray instead of the blue scale.
  noData: "#f4f5f7",
  noDataHover: "#e3e5e9",
  noDataLine: "#9aa1ad",
  textSecondary: "#4a505c",
};

const IN_SCOPE: ExpressionSpecification = ["==", ["get", "in_scope"], true];

const PADDING = { top: 32, bottom: 32, left: 32, right: 32 };

function layerIds(c: ChamberKey) {
  return {
    fill: `${c}-fill`,
    line: `${c}-line`,
    lineNoData: `${c}-line-nodata`,
    selected: `${c}-selected`,
    label: `${c}-label`,
    zipFill: `zip-${c}-fill`,
    zipLine: `zip-${c}-line`,
    zipSelected: `zip-${c}-selected`,
  };
}

const ZIP_FILL: ExpressionSpecification = [
  "match",
  ["coalesce", ["feature-state", "b"], -1],
  0, C.map1,
  1, C.map2,
  2, C.map3,
  3, C.map4,
  C.noData,
];

export function DistrictMap() {
  const router = useRouter();
  const { chamber, selected } = useChamber();
  const { metric, zip, setZip, data } = useDistrictView();
  // Map handlers are attached once, so they reach setZip through a ref.
  const setZipRef = useRef(setZip);
  useEffect(() => {
    setZipRef.current = setZip;
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let map: MlMap | null = null;

    (async () => {
      const [maplibregl, { Protocol }] = await Promise.all([
        import("maplibre-gl"),
        import("pmtiles"),
      ]);
      if (cancelled || !containerRef.current) return;

      maplibregl.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
      const protocol = new Protocol();
      maplibregl.addProtocol("pmtiles", protocol.tile);

      const m = new maplibregl.Map({
        container: containerRef.current,
        style: BASEMAP_STYLE,
        bounds: coverageBbox,
        fitBoundsOptions: { padding: PADDING },
        attributionControl: {
          compact: true,
          customAttribution: "Boundaries: U.S. Census Bureau TIGER/Line 2026",
        },
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      map = m;
      mapRef.current = m;
      if (process.env.NODE_ENV === "development") {
        (window as unknown as { __dpMap?: MlMap }).__dpMap = m;
      }
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

      m.on("load", () => {
        const map = m;
        // Compact attribution starts expanded on small screens; start it collapsed.
        m.getContainer()
          .querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show")
          ?.classList.remove("maplibregl-compact-show");
        const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;

        map.addSource(SOURCE, {
          type: "vector",
          url: `pmtiles://${window.location.origin}/data/boundaries.pmtiles`,
          promoteId: "id",
        });

        map.addLayer(
          {
            id: "county-line",
            type: "line",
            source: SOURCE,
            "source-layer": "county",
            paint: {
              "line-color": C.county,
              "line-width": ["case", ["get", "in_scope"], 1.25, 0.75],
              "line-dasharray": [3, 2],
            },
          },
          firstSymbol,
        );

        for (const c of CHAMBERS) {
          const ids = layerIds(c);
          map.addLayer(
            {
              id: ids.fill,
              type: "fill",
              source: SOURCE,
              "source-layer": c,
              layout: { visibility: "none" },
              paint: {
                "fill-color": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  ["case", IN_SCOPE, C.map3, C.noDataHover],
                  ["boolean", ["feature-state", "hover"], false],
                  ["case", IN_SCOPE, C.map2, C.noDataHover],
                  ["case", IN_SCOPE, C.map1, C.noData],
                ],
                "fill-opacity": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  0,
                  0.85,
                ],
              },
            },
            firstSymbol,
          );
          map.addLayer(
            {
              id: ids.line,
              type: "line",
              source: SOURCE,
              "source-layer": c,
              layout: { visibility: "none" },
              filter: IN_SCOPE,
              paint: { "line-color": C.map4, "line-width": 1 },
            },
            firstSymbol,
          );
          // Districts with no data yet: dashed gray outline, so the difference
          // doesn't rely on color alone.
          map.addLayer(
            {
              id: ids.lineNoData,
              type: "line",
              source: SOURCE,
              "source-layer": c,
              layout: { visibility: "none" },
              filter: ["!", IN_SCOPE],
              paint: { "line-color": C.noDataLine, "line-width": 1, "line-dasharray": [2, 2] },
            },
            firstSymbol,
          );
          map.addLayer({
            id: ids.selected,
            type: "line",
            source: SOURCE,
            "source-layer": c,
            layout: { visibility: "none", "line-join": "round" },
            filter: ["==", ["get", "id"], ""],
            paint: { "line-color": C.accent, "line-width": 3 },
          });
          map.addLayer({
            id: ids.label,
            type: "symbol",
            source: SOURCE,
            "source-layer": `${c}_label`,
            layout: {
              visibility: "none",
              "text-field": ["get", "label"],
              "text-font": ["Noto Sans Bold"],
              "text-size": 12,
              "text-padding": 4,
            },
            paint: {
              "text-color": C.text,
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.5,
            },
          });

          let hoverId: string | number | undefined;
          map.on("mousemove", ids.fill, (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f || f.id === hoverId) return;
            if (hoverId !== undefined) {
              map.setFeatureState({ source: SOURCE, sourceLayer: c, id: hoverId }, { hover: false });
            }
            hoverId = f.id;
            map.setFeatureState({ source: SOURCE, sourceLayer: c, id: hoverId! }, { hover: true });
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", ids.fill, () => {
            if (hoverId !== undefined) {
              map.setFeatureState({ source: SOURCE, sourceLayer: c, id: hoverId }, { hover: false });
            }
            hoverId = undefined;
            map.getCanvas().style.cursor = "";
          });
          map.on("click", ids.fill, (e: MapLayerMouseEvent) => {
            // A click on a ZIP inside the open district selects the ZIP instead.
            if (map.queryRenderedFeatures(e.point, { layers: [ids.zipFill] }).length) return;
            const id = e.features?.[0]?.properties?.id;
            if (typeof id === "string") router.push(`/district/${id}`);
          });
        }

        // ZIP code pieces of the open district, shaded by the selected metric.
        map.addSource(ZIPS, {
          type: "vector",
          url: `pmtiles://${window.location.origin}/data/zips.pmtiles`,
          promoteId: "id",
        });
        for (const c of CHAMBERS) {
          const ids = layerIds(c);
          const none = ["==", ["get", "district"], ""] as ExpressionSpecification;
          map.addLayer(
            {
              id: ids.zipFill,
              type: "fill",
              source: ZIPS,
              "source-layer": `zip_${c}`,
              layout: { visibility: "none" },
              filter: none,
              paint: { "fill-color": ZIP_FILL, "fill-opacity": 0.85 },
            },
            ids.selected,
          );
          map.addLayer(
            {
              id: ids.zipLine,
              type: "line",
              source: ZIPS,
              "source-layer": `zip_${c}`,
              layout: { visibility: "none" },
              filter: none,
              paint: { "line-color": "#ffffff", "line-width": 1 },
            },
            ids.selected,
          );
          map.addLayer(
            {
              id: ids.zipSelected,
              type: "line",
              source: ZIPS,
              "source-layer": `zip_${c}`,
              layout: { visibility: "none", "line-join": "round" },
              filter: none,
              paint: { "line-color": C.text, "line-width": 2.5 },
            },
            ids.label,
          );
          map.on("click", ids.zipFill, (e: MapLayerMouseEvent) => {
            const z = e.features?.[0]?.properties?.zcta;
            if (typeof z !== "string") return;
            setZipRef.current((cur) => (cur === z ? null : z));
          });
          map.on("mouseenter", ids.zipFill, () => {
            map.getCanvas().style.cursor = "pointer";
          });
        }
        setReady(true);
      });
    })().catch((err) => {
      console.error(err);
      if (!cancelled) setFailed(true);
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // The map is created once; router is stable across renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Show the current chamber's layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const c of CHAMBERS) {
      const vis = c === chamber ? "visible" : "none";
      for (const id of Object.values(layerIds(c))) map.setLayoutProperty(id, "visibility", vis);
    }
  }, [ready, chamber]);

  // Highlight and zoom to the selected district, or back to the full coverage area.
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const c of CHAMBERS) {
      const ids = layerIds(c);
      map.setFilter(ids.selected, ["==", ["get", "id"], selectedId ?? ""]);
      map.setFilter(ids.zipFill, ["==", ["get", "district"], selectedId ?? ""]);
      map.setFilter(ids.zipLine, ["==", ["get", "district"], selectedId ?? ""]);
      map.removeFeatureState({ source: SOURCE, sourceLayer: c });
    }
    if (selected) {
      map.setFeatureState(
        { source: SOURCE, sourceLayer: selected.chamber, id: selected.id },
        { selected: true },
      );
      map.fitBounds(selected.bbox, { padding: PADDING, maxZoom: 13, duration: 800 });
    } else {
      map.fitBounds(coverageBbox, { padding: PADDING, duration: 800 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedId]);

  // Shade the open district's ZIP codes by the selected metric.
  const shadeMetric = data && !data.metrics.includes(metric) ? data.metrics[0] : metric;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !data || !selected) return;
    const layer = `zip_${selected.chamber}`;
    map.removeFeatureState({ source: ZIPS, sourceLayer: layer });
    for (const z of data.zips) {
      map.setFeatureState(
        { source: ZIPS, sourceLayer: layer, id: `${data.districtId}~${z.zip}` },
        { b: bucket(z.figures[shadeMetric], data.breaks[shadeMetric]) },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, shadeMetric]);

  // Outline the selected ZIP, and zoom to it.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const c of CHAMBERS) {
      map.setFilter(layerIds(c).zipSelected, ["==", ["get", "id"], zip && selectedId ? `${selectedId}~${zip}` : ""]);
    }
  }, [ready, zip, selectedId]);

  const regionLabel = selected
    ? `Map of ${selected.name}`
    : `Map of ${CHAMBER_LABEL[chamber]} districts in Los Angeles County, the Bay Area and Sacramento County`;

  return (
    <div className={styles.wrap} role="region" aria-label={regionLabel}>
      {/* MapLibre sets its own aria-label on the container, so the descriptive label lives on the wrapper. */}
      <div ref={containerRef} className={styles.map} />
      {!ready && !failed ? <div className={`${styles.overlay} skeleton`} aria-hidden="true" /> : null}
      {failed ? (
        <div className={styles.overlay} role="alert">
          <p className={styles.error}>The map couldn&apos;t load. Search and district pages still work.</p>
        </div>
      ) : null}
    </div>
  );
}
