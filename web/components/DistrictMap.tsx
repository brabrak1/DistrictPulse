"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type {
  ExpressionSpecification,
  Map as MlMap,
  MapLayerMouseEvent,
} from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CHAMBERS,
  CHAMBER_LABEL,
  coverageBbox,
  type ChamberKey,
} from "@/lib/districts";
import { bucket, formatValue, METRIC_INFO } from "@/lib/metric-info";
import { useChamber } from "./ChamberContext";
import { useDistrictView } from "./DistrictView";
import styles from "./DistrictMap.module.css";

// Free, no-key basemap (OpenFreeMap, OpenStreetMap data). See docs/sources.md.
const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
const SOURCE = "boundaries";
/** One ZIP tile file per district type, so the map downloads only the one it shows. */
const zipSource = (c: ChamberKey) => `zips-${c}`;

// Design-system colors (mirrors styles/tokens.css; MapLibre needs literal values).
const C = {
  text: "#16191f",
  accent: "#1f5fcc",
  highlight: "#e3edfc",
  map1: "#eef3fc",
  map2: "#cfdff8",
  map3: "#9dbdef",
  map4: "#6497e2",
  // ZIP code shading: four clearly separate steps of one blue, light to dark.
  scale1: "#dce8fb",
  scale2: "#a3c2f1",
  scale3: "#5e92e0",
  scale4: "#2257b5",
  county: "#9aa1ad",
  // Districts with no data yet: neutral gray instead of the blue scale.
  noData: "#f4f5f7",
  noDataHover: "#e3e5e9",
  noDataLine: "#9aa1ad",
  textSecondary: "#4a505c",
};

const IN_SCOPE: ExpressionSpecification = ["==", ["get", "in_scope"], true];

const CITIES = "city-outlines";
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
  0,
  C.scale1,
  1,
  C.scale2,
  2,
  C.scale3,
  3,
  C.scale4,
  C.noData,
];

export function DistrictMap() {
  const router = useRouter();
  const { chamber, selected, city } = useChamber();
  const { metric, zip, setZip, data } = useDistrictView();
  // Map handlers are attached once, so they reach setZip through a ref.
  const setZipRef = useRef(setZip);
  useEffect(() => {
    setZipRef.current = setZip;
  });
  const containerRef = useRef<HTMLDivElement>(null);
  // Hover label for ZIP codes; updated directly so moving the mouse doesn't re-render.
  const tipRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // What the hover label needs, kept current for the map's handlers.
  const shadeMetric =
    data && !data.metrics.includes(metric) ? data.metrics[0] : metric;
  const viewRef = useRef({ data, shadeMetric, zip });
  useEffect(() => {
    viewRef.current = { data, shadeMetric, zip };
  });

  function hideTip() {
    if (tipRef.current) tipRef.current.hidden = true;
  }

  function showTip(zcta: unknown, point: { x: number; y: number }) {
    const tip = tipRef.current;
    const { data: d, shadeMetric: m, zip: current } = viewRef.current;
    if (!tip || typeof zcta !== "string" || !d || !m) return hideTip();
    const info = METRIC_INFO[m];
    const v = d.zips.find((z) => z.zip === zcta)?.figures[m];
    const [title, value, hint] = tip.children as unknown as HTMLElement[];
    title.textContent = `ZIP code ${zcta}`;
    value.textContent = `${info.label}: ${typeof v === "number" ? formatValue(v, info.format) : "no data"}`;
    hint.textContent =
      current === zcta
        ? "Click to go back to the whole district"
        : "Click to see its numbers";
    tip.hidden = false;
    // Keep the label inside the map, to the right of the pointer where it fits.
    const box = tip.parentElement!.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const x = point.x + 16 + w > box.width ? point.x - 16 - w : point.x + 16;
    const y = Math.min(Math.max(point.y - h / 2, 8), box.height - h - 8);
    tip.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`;
  }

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
        // On touch screens one finger scrolls the page and two move the map,
        // so swiping down the page over the map doesn't get stuck panning it.
        // Taps still open districts. Mouse and trackpad are unchanged.
        cooperativeGestures: window.matchMedia("(pointer: coarse)").matches,
      });
      map = m;
      mapRef.current = m;
      if (process.env.NODE_ENV === "development") {
        (window as unknown as { __dpMap?: MlMap }).__dpMap = m;
      }
      m.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "top-right",
      );

      m.on("load", () => {
        const map = m;
        // Compact attribution starts expanded on small screens; start it collapsed.
        m.getContainer()
          .querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show")
          ?.classList.remove("maplibregl-compact-show");
        const firstSymbol = map
          .getStyle()
          .layers.find((l) => l.type === "symbol")?.id;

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
              paint: {
                "line-color": C.noDataLine,
                "line-width": 1,
                "line-dasharray": [2, 2],
              },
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
              map.setFeatureState(
                { source: SOURCE, sourceLayer: c, id: hoverId },
                { hover: false },
              );
            }
            hoverId = f.id;
            map.setFeatureState(
              { source: SOURCE, sourceLayer: c, id: hoverId! },
              { hover: true },
            );
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", ids.fill, () => {
            if (hoverId !== undefined) {
              map.setFeatureState(
                { source: SOURCE, sourceLayer: c, id: hoverId },
                { hover: false },
              );
            }
            hoverId = undefined;
            map.getCanvas().style.cursor = "";
          });
          map.on("click", ids.fill, (e: MapLayerMouseEvent) => {
            // A click on a ZIP inside the open district selects the ZIP instead.
            if (
              map.queryRenderedFeatures(e.point, { layers: [ids.zipFill] })
                .length
            )
              return;
            const id = e.features?.[0]?.properties?.id;
            // Keep the reader where they are: the map stays in view beside
            // the page, so switching districts shouldn't jump back to the top.
            if (typeof id === "string")
              router.push(`/district/${id}`, { scroll: false });
          });
        }

        // ZIP code pieces of the open district, shaded by the selected metric.
        for (const c of CHAMBERS) {
          map.addSource(zipSource(c), {
            type: "vector",
            url: `pmtiles://${window.location.origin}/data/zips_${c}.pmtiles`,
            promoteId: "id",
          });
          const ids = layerIds(c);
          const none = [
            "==",
            ["get", "district"],
            "",
          ] as ExpressionSpecification;
          map.addLayer(
            {
              id: ids.zipFill,
              type: "fill",
              source: zipSource(c),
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
              source: zipSource(c),
              "source-layer": `zip_${c}`,
              layout: { visibility: "none" },
              filter: none,
              paint: {
                "line-color": [
                  "case",
                  ["boolean", ["feature-state", "hover"], false],
                  C.text,
                  "#ffffff",
                ],
                "line-width": [
                  "case",
                  ["boolean", ["feature-state", "hover"], false],
                  2,
                  1,
                ],
              },
            },
            ids.selected,
          );
          map.addLayer(
            {
              id: ids.zipSelected,
              type: "line",
              source: zipSource(c),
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
          let zipHover: string | number | undefined;
          const zipLayer = `zip_${c}`;
          map.on("mousemove", ids.zipFill, (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f) return;
            if (f.id !== zipHover) {
              if (zipHover !== undefined) {
                map.setFeatureState(
                  { source: zipSource(c), sourceLayer: zipLayer, id: zipHover },
                  { hover: false },
                );
              }
              zipHover = f.id;
              if (zipHover !== undefined) {
                map.setFeatureState(
                  { source: zipSource(c), sourceLayer: zipLayer, id: zipHover },
                  { hover: true },
                );
              }
            }
            showTip(f.properties?.zcta, e.point);
          });
          map.on("mouseleave", ids.zipFill, () => {
            if (zipHover !== undefined) {
              map.setFeatureState(
                { source: zipSource(c), sourceLayer: zipLayer, id: zipHover },
                { hover: false },
              );
            }
            zipHover = undefined;
            hideTip();
          });
          map.on("mouseenter", ids.zipFill, () => {
            map.getCanvas().style.cursor = "pointer";
          });
        }

        // The open city's outline (city pages only): a white halo under a dark line.
        map.addSource(CITIES, {
          type: "geojson",
          data: "/data/city_outlines.geojson",
        });
        for (const [id, color, width] of [
          ["city-halo", "#ffffff", 6],
          ["city-line", C.text, 3],
        ] as const) {
          map.addLayer({
            id,
            type: "line",
            source: CITIES,
            filter: ["==", ["get", "slug"], ""],
            paint: { "line-color": color, "line-width": width },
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
      for (const id of Object.values(layerIds(c)))
        map.setLayoutProperty(id, "visibility", vis);
    }
  }, [ready, chamber]);

  // Outline the open city and zoom to it.
  const citySlug = city?.slug ?? null;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const id of ["city-halo", "city-line"])
      map.setFilter(id, ["==", ["get", "slug"], citySlug ?? ""]);
    if (city) map.fitBounds(city.bbox, { padding: PADDING, duration: 800 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, citySlug]);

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
      map.fitBounds(selected.bbox, {
        padding: PADDING,
        maxZoom: 13,
        duration: 800,
      });
    } else if (!citySlug) {
      map.fitBounds(coverageBbox, { padding: PADDING, duration: 800 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedId]);

  // Shade the open district's ZIP codes by the selected metric.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !data || !selected) return;
    const layer = `zip_${selected.chamber}`;
    const source = zipSource(selected.chamber);
    map.removeFeatureState({ source, sourceLayer: layer });
    for (const z of data.zips) {
      map.setFeatureState(
        { source, sourceLayer: layer, id: `${data.districtId}~${z.zip}` },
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
      map.setFilter(layerIds(c).zipSelected, [
        "==",
        ["get", "id"],
        zip && selectedId ? `${selectedId}~${zip}` : "",
      ]);
    }
  }, [ready, zip, selectedId]);

  const regionLabel = selected
    ? `Map of ${selected.name}`
    : city
      ? `Map of ${city.name} and its ${CHAMBER_LABEL[chamber]} districts`
      : `Map of ${CHAMBER_LABEL[chamber]} districts in Los Angeles County, the Bay Area and Sacramento County`;

  return (
    <div className={styles.wrap} role="region" aria-label={regionLabel}>
      {/* MapLibre sets its own aria-label on the container, so the descriptive label lives on the wrapper. */}
      <div ref={containerRef} className={styles.map} />
      <div ref={tipRef} className={styles.tip} hidden aria-hidden="true">
        <span className={styles.tipTitle} />
        <span />
        <span className={styles.tipHint} />
      </div>
      {!ready && !failed ? (
        <div className={`${styles.overlay} skeleton`} aria-hidden="true" />
      ) : null}
      {failed ? (
        <div className={styles.overlay} role="alert">
          <p className={styles.error}>
            The map couldn&apos;t load. Search and district pages still work.
          </p>
        </div>
      ) : null}
    </div>
  );
}
