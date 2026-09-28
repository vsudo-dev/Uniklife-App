"use client";

import { useEffect, useRef } from "react";
import type { Map as MLMap, GeoJSONSource, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { KIND_META, type MapPin, type PinKind } from "@/lib/geo";

export type MapMode = "standard" | "satellite" | "dark";
export type Focus = { lat: number; lng: number; zoom?: number } | null;

const GLYPHS = "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf";

/**
 * The tile host.
 *
 * One, not several. Each source used to list a mirror alongside it and MapLibre
 * round-robins across them — but the .de and .fr mirrors enforce their own
 * hotlink and referer policies, so a share of tiles came back refused while the
 * rest loaded. That is what a single "Failed to fetch (0)" among a screen of
 * working tiles was.
 */
const OSM_TILES = ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"];

/**
 * Fonts that exist on the glyph server.
 *
 * "Open Sans Bold" does NOT — it 404s, and MapLibre then falls back to the next
 * name in the list. The labels looked right, so the failed request went
 * unnoticed: one 404 per glyph range, every time the map loaded.
 */
const TEXT_FONT = ["Open Sans Semibold"];

const STYLES: Record<MapMode, StyleSpecification> = {
  standard: {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      osm: {
        type: "raster",
        tiles: OSM_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [{ id: "osm", type: "raster", source: "osm" }],
  },
  satellite: {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      osm: {
        type: "raster",
        tiles: OSM_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [{ id: "osm", type: "raster", source: "osm" }],
  },
  dark: {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      osmDark: {
        type: "raster",
        tiles: OSM_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "osmDark",
        type: "raster",
        source: "osmDark",
        paint: {
          "raster-saturation": -0.85,
          "raster-contrast": 0.25,
          "raster-brightness-max": 0.45,
          "raster-brightness-min": 0.05,
        },
      },
    ],
  },
};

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

function featureCollection(pins: MapPin[], readyIcons: Set<string>) {
  const fancy = pins.length <= FANCY_PIN_LIMIT;
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => {
      const id = pinIconId(p.id);
      const icon = fancy && readyIcons.has(id) ? id : "";
      const kindMeta = KIND_META[p.kind] || KIND_META.supplier;
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
        properties: {
          id: p.id,
          name: p.name,
          color: kindMeta.color,
          verified: p.verified ? 1 : 0,
          icon,
        },
      };
    }),
  };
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

export function MapCanvas({
  pins,
  mode,
  focus,
  selectedId,
  onSelect,
  onBoundsChange,
}: {
  pins: MapPin[];
  mode: MapMode;
  focus: Focus;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onBoundsChange?: (center: { lat: number; lng: number }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const pinsRef = useRef(pins);
  const onSelectRef = useRef(onSelect);
  const onBoundsChangeRef = useRef(onBoundsChange);

  pinsRef.current = pins;
  onSelectRef.current = onSelect;
  onBoundsChangeRef.current = onBoundsChange;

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
        const kindMeta = KIND_META[p.kind] || KIND_META.supplier;
        const data = await buildGoogleMapsPin(p, kindMeta.color);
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

  useEffect(() => {
    let cancelled = false;
    readyRef.current = false;

    (async () => {
      const maplibre = (await import("maplibre-gl")).default;
      if (cancelled || !containerRef.current) return;

      const map = new maplibre.Map({
        container: containerRef.current,
        style: STYLES[mode] || STYLES.standard,
        center: [focus?.lng ?? 78.9629, focus?.lat ?? 20.5937],
        zoom: focus?.zoom ?? (pinsRef.current.length === 1 ? 12 : 5),
        maxZoom: 19,
        attributionControl: { compact: true },
      });
      mapRef.current = map;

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

        console.warn("[map]", err.message);
      });

      map.on("load", () => {
        if (cancelled) return;

        map.addSource("biz", {
          type: "geojson",
          data: featureCollection(pinsRef.current, readyIcons.current),
          cluster: true,
          clusterMaxZoom: 11,
          clusterRadius: 42,
        });

        // Cluster circle
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "biz",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#2563EB",
            "circle-opacity": 0.9,
            "circle-radius": ["step", ["get", "point_count"], 18, 5, 24, 15, 32],
            "circle-stroke-width": 3.5,
            "circle-stroke-color": "#ffffff",
          },
        });

        // Cluster count text
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "biz",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": TEXT_FONT,
            "text-size": 13,
          },
          paint: { "text-color": "#ffffff" },
        });

        // Fallback dot pin if custom icon not ready
        map.addLayer({
          id: "point-fallback",
          type: "circle",
          source: "biz",
          filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "icon"], ""]],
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
          filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "icon"], ""]],
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": 0.85,
            "icon-anchor": "bottom",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Selected Pin highlight halo
        map.addLayer({
          id: "point-selected-ring",
          type: "circle",
          source: "biz",
          filter: ["==", ["get", "id"], selectedId ?? "__none__"],
          paint: {
            "circle-color": "rgba(37, 99, 235, 0.2)",
            "circle-radius": 24,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#2563EB",
          },
        });

        for (const layer of ["point-fallback", "point-gpin"]) {
          map.on("click", layer, (e) => {
            const id = e.features?.[0]?.properties?.id;
            if (id) onSelectRef.current(String(id));
          });
        }

        map.on("click", "clusters", async (e) => {
          const feats = map.queryRenderedFeatures(e.point, { layers: ["clusters"] });
          const clusterId = feats[0]?.properties?.cluster_id;
          if (clusterId == null) return;
          const src = map.getSource("biz") as GeoJSONSource;
          try {
            const zoom = await src.getClusterExpansionZoom(clusterId);
            const geom = feats[0].geometry;
            if (geom.type === "Point") {
              map.easeTo({ center: geom.coordinates as [number, number], zoom });
            }
          } catch {
            /* ignore */
          }
        });

        for (const layer of ["point-fallback", "point-gpin", "clusters"]) {
          map.on("mouseenter", layer, () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", layer, () => {
            map.getCanvas().style.cursor = "";
          });
        }

        map.on("moveend", () => {
          const c = map.getCenter();
          onBoundsChangeRef.current?.({ lat: c.lat, lng: c.lng });
        });

        readyRef.current = true;
        void syncPinIconsRef.current();
      });
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      readyIcons.current.clear();
      failedIcons.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Update source data when filtered pins change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("biz") as GeoJSONSource | undefined;
    src?.setData(featureCollection(pins, readyIcons.current));
    void syncPinIconsRef.current();
  }, [pins]);

  // Update selected pin halo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getLayer("point-selected-ring")) return;
    map.setFilter("point-selected-ring", ["==", ["get", "id"], selectedId ?? "__none__"]);
  }, [selectedId]);

  // Focus transition
  useEffect(() => {
    if (!focus) return;
    mapRef.current?.flyTo({
      center: [focus.lng, focus.lat],
      zoom: focus.zoom ?? 12,
      speed: 1.5,
      curve: 1.4,
    });
  }, [focus]);

  return <div ref={containerRef} className="h-full w-full select-none" />;
}
