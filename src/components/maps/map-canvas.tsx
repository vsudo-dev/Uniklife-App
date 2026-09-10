"use client";

import { useEffect, useRef } from "react";
import type { Map as MLMap, GeoJSONSource, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { KIND_META, type MapPin, type PinKind } from "@/lib/geo";

export type MapMode = "standard" | "satellite" | "dark";
export type Focus = { lat: number; lng: number; zoom?: number } | null;

const GLYPHS = "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf";

const STYLES: Record<MapMode, StyleSpecification> = {
  standard: {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      osm: {
        type: "raster",
        tiles: [
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          "https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
        ],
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
        tiles: [
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          "https://a.tile.openstreetmap.de/{z}/{x}/{y}.png",
        ],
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
        tiles: [
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          "https://a.tile.openstreetmap.de/{z}/{x}/{y}.png",
        ],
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

function featureCollection(pins: MapPin[], readyIcons: Set<string>) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => {
      const id = pinIconId(p.id);
      const icon = readyIcons.has(id) ? id : "";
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
            "text-font": ["Open Sans Bold", "Open Sans Semibold"],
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
