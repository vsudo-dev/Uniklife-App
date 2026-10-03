"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, GeoJSONSource, StyleSpecification, FilterSpecification, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map-bubbles.css";
import { pinColor, type MapPin, type PinKind } from "@/lib/geo";

export type MapMode = "standard" | "satellite" | "dark";
export type Focus = { lat: number; lng: number; zoom?: number } | null;

/**
 * The tile host: tile.openstreetmap.org, one host, no mirrors (the .de/.fr
 * mirrors refuse hotlinked tiles). CARTO basemaps were tried on 2026-10-03 and
 * now watermark every tile "API KEY REQUIRED" without a key, so do not switch
 * to them without a CARTO account.
 *
 * No glyphs: the map draws no text symbol layers (pins are icons, bubbles are
 * HTML).
 */
const OSM_TILES = ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"];

const ATTRIBUTION = "© OpenStreetMap contributors";

const rasterStyle = (paint?: Record<string, number>): StyleSpecification => ({
  version: 8,
  sources: {
    base: {
      type: "raster",
      tiles: OSM_TILES,
      tileSize: 256,
      maxzoom: 19,
      attribution: ATTRIBUTION,
    },
  },
  layers: [{ id: "base", type: "raster", source: "base", ...(paint ? { paint } : {}) }],
});

const STYLES: Record<MapMode, StyleSpecification> = {
  standard: rasterStyle(),
  satellite: rasterStyle(),
  dark: rasterStyle({
    "raster-saturation": -0.85,
    "raster-contrast": 0.25,
    "raster-brightness-max": 0.45,
    "raster-brightness-min": 0.05,
  }),
};

/** Tile failures before the "Map tiles unavailable" notice shows. */
const TILE_FAIL_THRESHOLD = 3;

const pinIconId = (pinId: string) => `gpin-${pinId}`;

/**
 * Above this many pins, no per-pin teardrop icons.
 *
 * Each one is a canvas drawing plus (often) a logo download and an addImage
 * into the style's sprite atlas. That is lovely for a business page's single
 * pin and ruinous for the ~5,000-business directory: thousands of image loads
 * and a sprite atlas that never stops growing. Large sets draw as plain
 * coloured circles (still clustered), which the GPU does for free.
 */
const FANCY_PIN_LIMIT = 200;

/** Clusters split into places and pins above this zoom. */
const CLUSTER_MAX_ZOOM = 11;
const CLUSTER_RADIUS = 42;

/** Two pins closer than this (about 1 m) are the same spot on the map. */
const placeKey = (p: MapPin) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

/**
 * The GeoJSON the map draws.
 *
 * Pins that share one point — every bulk-imported business sits on its
 * city/district centroid (0264), so Hyderabad alone is hundreds deep — become
 * ONE "place" feature carrying the member ids and a count. Hundreds of circles
 * stacked on one pixel could never be told apart or clicked; one place bubble
 * opens the list of who is there. `n` is summed through clustering, so a
 * cluster's number is businesses, not places.
 */
function featureCollection(pins: MapPin[], readyIcons: Set<string>) {
  const fancy = pins.length <= FANCY_PIN_LIMIT;
  const groups = new Map<string, MapPin[]>();
  for (const p of pins) {
    const k = placeKey(p);
    const g = groups.get(k);
    if (g) g.push(p);
    else groups.set(k, [p]);
  }
  const features = [];
  for (const [k, g] of groups) {
    const p = g[0];
    const geometry = { type: "Point" as const, coordinates: [p.lng, p.lat] };
    if (g.length === 1) {
      const id = pinIconId(p.id);
      features.push({
        type: "Feature" as const,
        geometry,
        properties: {
          id: p.id,
          name: p.name,
          color: pinColor(p),
          verified: p.verified ? 1 : 0,
          icon: fancy && readyIcons.has(id) ? id : "",
          n: 1,
        } as Record<string, string | number>,
      });
    } else {
      features.push({
        type: "Feature" as const,
        geometry,
        properties: {
          id: `place:${k}`,
          place: 1,
          ids: g.map((x) => x.id).join(","),
          n: g.length,
        } as Record<string, string | number>,
      });
    }
  }
  return { type: "FeatureCollection" as const, features };
}

/**
 * Generate an authentic Google Maps teardrop marker pin with shadow,
 * colored teardrop body, white circular viewport, and inner business logo
 * or clean initial.
 */
async function buildGoogleMapsPin(
  pin: MapPin,
  color: string,
): Promise<ImageData | null> {
  const WIDTH = 64;  // Output width (retina 2x)
  const HEIGHT = 84; // Output height with needle tip
  const R = 22;      // Top circle radius
  const CX = WIDTH / 2;
  const CY = R + 8;  // Center of top circle
  const TIP_Y = HEIGHT - 8; // Bottom needle point

  try {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Optional business logo image load
    let logoImg: HTMLImageElement | null = null;
    if (pin.logoUrl) {
      try {
        logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = "anonymous";
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("logo load fail"));
          el.src = pin.logoUrl!;
        });
      } catch {
        logoImg = null;
      }
    }

    // 1. Drop shadow
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.42)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;

    // 2. Google Maps Teardrop path
    ctx.beginPath();
    ctx.arc(CX, CY, R, Math.PI * 0.8, Math.PI * 0.2, false);
    ctx.lineTo(CX, TIP_Y);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();

    // 3. Crisp white outer border around the teardrop
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();

    // 4. White inner circle for logo or symbol
    const INNER_R = R - 6;
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, INNER_R, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.restore();

    // 5. Draw logo or letter initial
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(CX, CY, INNER_R - 1, 0, Math.PI * 2);
      ctx.clip();
      const side = Math.min(logoImg.width, logoImg.height) || 1;
      ctx.drawImage(
        logoImg,
        (logoImg.width - side) / 2,
        (logoImg.height - side) / 2,
        side,
        side,
        CX - INNER_R,
        CY - INNER_R,
        INNER_R * 2,
        INNER_R * 2,
      );
      ctx.restore();
    } else {
      // Bold 1st letter of business name or category
      ctx.save();
      ctx.font = "bold 17px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      const initial = (pin.name || "B").charAt(0).toUpperCase();
      ctx.fillText(initial, CX, CY + 0.5);
      ctx.restore();
    }

    // 6. Verified badge pip (top-right of pin)
    if (pin.verified) {
      const VX = CX + R - 4;
      const VY = CY - R + 5;
      const VR = 7.5;

      ctx.save();
      ctx.beginPath();
      ctx.arc(VX, VY, VR, 0, Math.PI * 2);
      ctx.fillStyle = "#10B981";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();

      // White checkmark
      ctx.beginPath();
      ctx.moveTo(VX - 3.5, VY - 0.5);
      ctx.lineTo(VX - 1, VY + 2);
      ctx.lineTo(VX + 3.5, VY - 2.5);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }

    return ctx.getImageData(0, 0, WIDTH, HEIGHT);
  } catch {
    return null;
  }
}

export type LngLatBounds = [[number, number], [number, number]];

/**
 * One-shot camera instructions from the page. `seq` makes each one distinct,
 * so sending the same fit twice (e.g. "Reset view" pressed again) still runs.
 */
export type MapCommand =
  | { seq: number; kind: "fly"; lat: number; lng: number; zoom?: number }
  | { seq: number; kind: "fit"; bounds: LngLatBounds; maxZoom?: number }
  | { seq: number; kind: "zoom"; delta: number };

/** A place (one shared point, or a cluster that cannot split further) the user opened. */
export type OpenPlace = { ids: string[]; lat: number; lng: number };

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Ease-in-out cubic: a flight that settles instead of stopping dead. */
const EASE = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const FLY_MS = 750;

/** Bubble tier by business count — size and brand hue grow together. */
function bubbleTier(n: number): { size: number; tier: string } {
  if (n < 10) return { size: 34, tier: "t1" };
  if (n < 50) return { size: 40, tier: "t2" };
  if (n < 200) return { size: 48, tier: "t3" };
  if (n < 1000) return { size: 56, tier: "t4" };
  return { size: 64, tier: "t5" };
}

const abbreviate = (n: number) =>
  n >= 10000
    ? `${Math.round(n / 1000)}k`
    : n >= 1000
      ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`
      : String(n);

type HtmlMarker = {
  marker: Marker;
  el: HTMLElement;
  lng: number;
  lat: number;
  /** Member ids for a place; "" for a cluster (resolved lazily on click). */
  ids: string;
};

export function MapCanvas({
  pins,
  mode,
  focus,
  command,
  homeBounds,
  selectedId,
  highlightId,
  onSelect,
  onOpenPlace,
  onBoundsChange,
}: {
  pins: MapPin[];
  mode: MapMode;
  focus?: Focus;
  command?: MapCommand | null;
  /** The default view when nothing else says where to look. */
  homeBounds?: LngLatBounds;
  selectedId: string | null;
  /** A business hovered in a list outside the map — its pin or bubble lights up. */
  highlightId?: string | null;
  onSelect: (id: string) => void;
  onOpenPlace?: (place: OpenPlace) => void;
  onBoundsChange?: (center: { lat: number; lng: number }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const pinsRef = useRef(pins);
  const onSelectRef = useRef(onSelect);
  const onOpenPlaceRef = useRef(onOpenPlace);
  const onBoundsChangeRef = useRef(onBoundsChange);
  const selectedRef = useRef(selectedId);
  const highlightRef = useRef(highlightId ?? null);
  /** Where the camera was, so switching map style does not throw the view away. */
  const cameraRef = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const markersRef = useRef<Map<string, HtmlMarker>>(new Map());
  const applyStatesRef = useRef<() => void>(() => {});
  const fitRef = useRef<((b: LngLatBounds, maxZoom?: number) => void) | null>(null);
  const tileFailsRef = useRef(0);
  const [tilesDown, setTilesDown] = useState(false);
  const [retry, setRetry] = useState(0);

  pinsRef.current = pins;
  onSelectRef.current = onSelect;
  onOpenPlaceRef.current = onOpenPlace;
  onBoundsChangeRef.current = onBoundsChange;
  selectedRef.current = selectedId;
  highlightRef.current = highlightId ?? null;

  const readyIcons = useRef<Set<string>>(new Set());
  const failedIcons = useRef<Set<string>>(new Set());
  const syncPinIconsRef = useRef<() => Promise<void>>(async () => {});

  syncPinIconsRef.current = async () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;

    if (pinsRef.current.length > FANCY_PIN_LIMIT) return;
    const todo = pinsRef.current.filter((p) => {
      const id = pinIconId(p.id);
      return !readyIcons.current.has(id) && !failedIcons.current.has(id);
    });
    if (!todo.length) return;

    let added = false;
    await Promise.all(
      todo.map(async (p) => {
        const id = pinIconId(p.id);
        const data = await buildGoogleMapsPin(p, pinColor(p));
        if (!mapRef.current) return;
        if (!data) {
          failedIcons.current.add(id);
          return;
        }
        try {
          if (!map.hasImage(id)) {
            map.addImage(id, data, { pixelRatio: 2 });
          }
          readyIcons.current.add(id);
          added = true;
        } catch {
          failedIcons.current.add(id);
        }
      }),
    );

    if (!added || !mapRef.current) return;
    const src = map.getSource("biz") as GeoJSONSource | undefined;
    src?.setData(featureCollection(pinsRef.current, readyIcons.current));
  };

  /**
   * Selected / hovered state on the HTML bubbles. A place bubble matches when
   * the id is one of its members; a cluster matches when the pin sits inside
   * its footprint on screen (the cluster radius), which is what the eye reads
   * as "that bubble contains it" without asking the index for every leaf.
   */
  applyStatesRef.current = () => {
    const map = mapRef.current;
    if (!map) return;
    const sel = selectedRef.current;
    const hot = highlightRef.current;
    const hotPin = hot ? pinsRef.current.find((p) => p.id === hot) : undefined;
    const hotPx = hotPin ? map.project([hotPin.lng, hotPin.lat]) : null;
    let bestHot: HtmlMarker | null = null;
    let bestD = Infinity;
    for (const m of markersRef.current.values()) {
      const members = m.ids ? m.ids.split(",") : null;
      m.el.classList.toggle("is-selected", !!sel && !!members?.includes(sel));
      m.el.classList.remove("is-hot");
      if (!hot || !hotPx) continue;
      if (members) {
        if (members.includes(hot)) {
          bestHot = m;
          bestD = -1;
        }
        continue;
      }
      const px = map.project([m.lng, m.lat]);
      const d = Math.hypot(px.x - hotPx.x, px.y - hotPx.y);
      if (d < CLUSTER_RADIUS + 8 && d < bestD) {
        bestHot = m;
        bestD = d;
      }
    }
    bestHot?.el.classList.add("is-hot");
    if (map.getLayer("point-hover-ring")) {
      map.setFilter("point-hover-ring", ["==", ["get", "id"], hot ?? "__none__"]);
    }
  };

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let resizeObs: ResizeObserver | null = null;
    readyRef.current = false;
    tileFailsRef.current = 0;
    setTilesDown(false);
    const markers = markersRef.current;

    (async () => {
      const maplibre = (await import("maplibre-gl")).default;
      if (cancelled || !containerRef.current) return;

      const cam = cameraRef.current;
      const map = new maplibre.Map({
        container: containerRef.current,
        style: STYLES[mode] || STYLES.standard,
        ...(cam
          ? { center: cam.center, zoom: cam.zoom }
          : focus || !homeBounds
            ? {
                center: [focus?.lng ?? 78.9629, focus?.lat ?? 20.5937] as [number, number],
                zoom: focus?.zoom ?? (pinsRef.current.length === 1 ? 12 : 5),
              }
            : { bounds: homeBounds, fitBoundsOptions: { padding: 32 } }),
        maxZoom: 19,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      /* Keep the canvas matched to its box: a phone rotating, the rail
         collapsing or a sheet opening all change it, and MapLibre only reads
         the size once at creation. */
      if (containerRef.current && typeof ResizeObserver !== "undefined") {
        resizeObs = new ResizeObserver(() => mapRef.current?.resize());
        resizeObs.observe(containerRef.current);
      }

      /**
       * Which map errors are worth a line in the console.
       *
       * Not the aborted ones. Every pan cancels the tiles that were in flight,
       * and each cancellation arrives here as an AJAXError with status 0 — a
       * request that was deliberately abandoned, described as a failure. With no
       * listener attached MapLibre logs all of them, which is how a normal drag
       * produced eleven console errors about nothing.
       *
       * A listener replaces that default logging, so a genuine failure — a tile
       * host actually refusing, a style that will not parse — is now reported on
       * purpose instead of being buried in the noise.
       */
      map.on("error", (e) => {
        const err = e?.error as (Error & { status?: number }) | undefined;
        if (!err) return;

        const aborted =
          err.name === "AbortError" ||
          // MapLibre's AJAXError for a cancelled request: status 0, no response.
          (err.name === "AJAXError" && (err.status === 0 || err.status === undefined));

        if (aborted) return;

        // A tile that genuinely failed (not a cancelled pan). A few of them
        // means the host is down or blocked — say so instead of a blank map.
        const ev = e as { tile?: unknown; sourceId?: string };
        if (ev.tile || ev.sourceId === "base") {
          tileFailsRef.current += 1;
          if (tileFailsRef.current >= TILE_FAIL_THRESHOLD) setTilesDown(true);
        }

        console.warn("[map]", err.message);
      });

      /** Fly (or jump, for reduced motion) so `bounds` fills the view. */
      const fitTo = (bounds: LngLatBounds, maxZoom = 15) => {
        map.fitBounds(bounds, {
          padding: { top: 72, bottom: 72, left: 56, right: 56 },
          maxZoom,
          duration: prefersReducedMotion() ? 0 : FLY_MS,
          easing: EASE,
        });
      };
      fitRef.current = fitTo;

      const easeTo = (lng: number, lat: number, zoom: number) =>
        map.easeTo({ center: [lng, lat], zoom, duration: prefersReducedMotion() ? 0 : FLY_MS, easing: EASE });

      const openPlace = (ids: string[], lng: number, lat: number) => {
        onOpenPlaceRef.current?.({ ids, lat, lng });
        easeTo(lng, lat, Math.max(map.getZoom(), CLUSTER_MAX_ZOOM + 1));
      };

      /**
       * A cluster click flies to fit its members. When that would not bring
       * the camera meaningfully closer — every member on one point, or already
       * at the zoom where clusters split — it opens the list instead, so a
       * click never loops on "zoom in, still one bubble".
       */
      const clickCluster = async (clusterId: number, lng: number, lat: number) => {
        const src = map.getSource("biz") as GeoJSONSource | undefined;
        if (!src) return;
        try {
          const leaves = await src.getClusterLeaves(clusterId, 100000, 0);
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          const ids: string[] = [];
          for (const f of leaves) {
            if (f.geometry.type !== "Point") continue;
            const [x, y] = f.geometry.coordinates;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
            const p = f.properties || {};
            if (p.place) ids.push(...String(p.ids).split(","));
            else if (p.id) ids.push(String(p.id));
          }
          const degenerate = maxX - minX < 1e-5 && maxY - minY < 1e-5;
          if (!degenerate) {
            const bounds: LngLatBounds = [[minX, minY], [maxX, maxY]];
            const target = map.cameraForBounds(bounds, { padding: 72, maxZoom: 15 });
            if (target?.zoom != null && target.zoom - map.getZoom() > 0.4) {
              fitTo(bounds);
              return;
            }
            const z = await src.getClusterExpansionZoom(clusterId);
            if (z - map.getZoom() > 0.4) {
              easeTo(lng, lat, z);
              return;
            }
          }
          openPlace(ids, lng, lat);
        } catch {
          /* the cluster went away mid-click (data changed) — nothing to do */
        }
      };

      /**
       * Clusters and places are HTML bubbles, not GL circles, so they can pop
       * in and pulse with CSS. Only the handful on screen exist at any time —
       * the single points stay on the GPU. Rebuilt at most once a frame.
       */
      const syncMarkers = () => {
        raf = 0;
        if (cancelled || !map.getSource("biz") || !map.isSourceLoaded("biz")) return;
        const seen = new Set<string>();
        for (const f of map.querySourceFeatures("biz")) {
          const p = f.properties || {};
          const isCluster = !!p.cluster;
          if (!isCluster && !p.place) continue;
          const key = isCluster ? `c${p.cluster_id}` : String(p.id);
          if (seen.has(key) || f.geometry.type !== "Point") continue;
          seen.add(key);
          if (markers.has(key)) continue;

          const [lng, lat] = f.geometry.coordinates as [number, number];
          const n = Number(p.n) || Number(p.point_count) || 0;
          const { size, tier } = bubbleTier(n);
          const el = document.createElement("button");
          el.type = "button";
          el.className = `umap-marker umap-${tier}${isCluster ? "" : " umap-place"}`;
          el.style.setProperty("--umap-size", `${size}px`);
          el.setAttribute(
            "aria-label",
            isCluster ? `${n} businesses, zoom in` : `${n} businesses at this place, show list`,
          );
          const bubble = document.createElement("span");
          bubble.className = "umap-bubble";
          bubble.textContent = abbreviate(n);
          el.appendChild(bubble);
          const ids = isCluster ? "" : String(p.ids || "");
          const clusterId = Number(p.cluster_id);
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (isCluster) void clickCluster(clusterId, lng, lat);
            else openPlace(ids.split(","), lng, lat);
          });
          const marker = new maplibre.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
          markers.set(key, { marker, el, lng, lat, ids });
        }
        for (const [key, m] of markers) {
          if (!seen.has(key)) {
            m.marker.remove();
            markers.delete(key);
          }
        }
        applyStatesRef.current();
      };
      const scheduleSync = () => {
        if (!raf) raf = requestAnimationFrame(syncMarkers);
      };

      map.on("load", () => {
        if (cancelled) return;

        map.addSource("biz", {
          type: "geojson",
          data: featureCollection(pinsRef.current, readyIcons.current),
          cluster: true,
          clusterMaxZoom: CLUSTER_MAX_ZOOM,
          clusterRadius: CLUSTER_RADIUS,
          clusterProperties: { n: ["+", ["get", "n"]] },
        });

        const single: FilterSpecification = [
          "all",
          ["!", ["has", "point_count"]],
          ["!", ["has", "place"]],
        ];

        // Hover and selection rings sit under the pin so the pin stays readable.
        map.addLayer({
          id: "point-hover-ring",
          type: "circle",
          source: "biz",
          filter: ["==", ["get", "id"], "__none__"],
          paint: {
            "circle-color": "rgba(201, 162, 39, 0.22)",
            "circle-radius": 20,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#c9a227",
          },
        });

        map.addLayer({
          id: "point-selected-ring",
          type: "circle",
          source: "biz",
          filter: ["==", ["get", "id"], selectedRef.current ?? "__none__"],
          paint: {
            "circle-color": "rgba(20, 64, 110, 0.18)",
            "circle-radius": 24,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#c9a227",
          },
        });

        // Fallback dot pin if custom icon not ready
        map.addLayer({
          id: "point-fallback",
          type: "circle",
          source: "biz",
          filter: ["all", single, ["==", ["get", "icon"], ""]],
          paint: {
            "circle-color": ["get", "color"],
            "circle-radius": 8,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#ffffff",
          },
        });

        // Google Maps Teardrop pin layer
        map.addLayer({
          id: "point-gpin",
          type: "symbol",
          source: "biz",
          filter: ["all", single, ["!=", ["get", "icon"], ""]],
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": 0.85,
            "icon-anchor": "bottom",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        for (const layer of ["point-fallback", "point-gpin"]) {
          map.on("click", layer, (e) => {
            const id = e.features?.[0]?.properties?.id;
            if (id) onSelectRef.current(String(id));
          });
          map.on("mouseenter", layer, () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", layer, () => {
            map.getCanvas().style.cursor = "";
          });
        }

        map.on("render", scheduleSync);

        map.on("moveend", () => {
          const c = map.getCenter();
          cameraRef.current = { center: [c.lng, c.lat], zoom: map.getZoom() };
          onBoundsChangeRef.current?.({ lat: c.lat, lng: c.lng });
        });

        readyRef.current = true;
        scheduleSync();
        void syncPinIconsRef.current();
      });
    })();

    return () => {
      cancelled = true;
      resizeObs?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      for (const m of markers.values()) m.marker.remove();
      markers.clear();
      mapRef.current?.remove();
      mapRef.current = null;
      fitRef.current = null;
      readyIcons.current.clear();
      failedIcons.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, retry]);

  // Update source data when filtered pins change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("biz") as GeoJSONSource | undefined;
    src?.setData(featureCollection(pins, readyIcons.current));
    void syncPinIconsRef.current();
  }, [pins]);

  // Selected pin ring (single pins) and selected bubble (places).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getLayer("point-selected-ring")) return;
    map.setFilter("point-selected-ring", ["==", ["get", "id"], selectedId ?? "__none__"]);
    applyStatesRef.current();
  }, [selectedId]);

  useEffect(() => {
    if (readyRef.current) applyStatesRef.current();
  }, [highlightId]);

  /* Focus transition — keyed on the values, not the object: callers pass a
     fresh `{…}` literal on every render, and keying on identity re-flew the
     camera back to it each time anything re-rendered. */
  const focusKey = focus ? `${focus.lat},${focus.lng},${focus.zoom ?? ""}` : "";
  useEffect(() => {
    const map = mapRef.current;
    if (!focus || !map) return;
    const opts = { center: [focus.lng, focus.lat] as [number, number], zoom: focus.zoom ?? 12 };
    if (prefersReducedMotion()) map.jumpTo(opts);
    else map.flyTo({ ...opts, speed: 1.5, curve: 1.4 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  // One-shot camera commands from the page.
  useEffect(() => {
    const map = mapRef.current;
    if (!command || !map) return;
    const reduce = prefersReducedMotion();
    if (command.kind === "fit") {
      fitRef.current?.(command.bounds, command.maxZoom);
    } else if (command.kind === "fly") {
      const zoom = command.zoom ?? Math.max(map.getZoom(), 12);
      const center: [number, number] = [command.lng, command.lat];
      if (reduce) map.jumpTo({ center, zoom });
      else map.flyTo({ center, zoom, duration: 900, curve: 1.42, easing: EASE });
    } else if (command.kind === "zoom") {
      map.easeTo({ zoom: map.getZoom() + command.delta, duration: reduce ? 0 : 300 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.seq]);

  // Inline position, not classes: maplibre-gl.css sets .maplibregl-map
  // { position: relative } on this element, which silently beat "absolute
  // inset-0" and left the map 0px tall on phones.
  return (
    <>
      <div
        ref={containerRef}
        className="umap select-none"
        style={{ position: "absolute", inset: 0 }}
      />
      {tilesDown && (
        <div
          role="status"
          className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink shadow-md ring-1 ring-line"
        >
          Map tiles unavailable —
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            className="font-semibold text-brand underline-offset-2 hover:underline"
          >
            retry
          </button>
        </div>
      )}
    </>
  );
}
