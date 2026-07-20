"use client";

import { useEffect, useRef } from "react";
import type { Map as MLMap, GeoJSONSource, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { KIND_META, type MapPin } from "@/lib/geo";

type Mode = "standard" | "dark";
type Focus = { lat: number; lng: number; zoom?: number } | null;

const GLYPHS = "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf";

const STYLES: Record<Mode, StyleSpecification> = {
  standard: {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" },
    },
    layers: [{ id: "osm", type: "raster", source: "osm" }],
  },
  dark: {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      carto: {
        type: "raster",
        tiles: ["https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png", "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 20,
        attribution: "© OpenStreetMap © CARTO",
      },
    },
    layers: [{ id: "carto", type: "raster", source: "carto" }],
  },
};

/** Stable per-business image id so we register each logo only once. */
const logoIconId = (pinId: string) => `logo-${pinId}`;

function featureCollection(pins: MapPin[], readyIcons: Set<string>) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => {
      const icon = p.logoUrl && readyIcons.has(logoIconId(p.id)) ? logoIconId(p.id) : "";
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
        properties: {
          id: p.id,
          color: KIND_META[p.kind].color,
          verified: p.verified ? 1 : 0,
          // "" (not absent) so `has` is false-y only via the icon layer filter below.
          icon,
        },
      };
    }),
  };
}

/**
 * Draw a business logo as a circular map marker: cover-cropped into a circle
 * with a white ring and a soft shadow, matching the circle pins it replaces.
 * Returns ImageData for map.addImage. Null when the image can't be read
 * (CORS-tainted canvas or a broken URL) so the caller can fall back to a dot.
 */
async function buildLogoIcon(url: string, ring: string): Promise<ImageData | null> {
  const SIZE = 96; // 2x for retina; icon-size scales it down
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous"; // required to read pixels back out
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("load failed"));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const c = SIZE / 2;
    const r = c - 8;

    ctx.save();
    ctx.shadowColor = "rgba(15,23,42,0.35)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();

    // Cover-crop the logo into the circle.
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, r - 4, 0, Math.PI * 2);
    ctx.clip();
    const side = Math.min(img.width, img.height) || 1;
    ctx.drawImage(
      img,
      (img.width - side) / 2,
      (img.height - side) / 2,
      side,
      side,
      c - (r - 4),
      c - (r - 4),
      (r - 4) * 2,
      (r - 4) * 2,
    );
    ctx.restore();

    // Category-coloured ring so the pin still reads as a map marker.
    ctx.beginPath();
    ctx.arc(c, c, r - 2, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = ring;
    ctx.stroke();

    return ctx.getImageData(0, 0, SIZE, SIZE);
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
}: {
  pins: MapPin[];
  mode: Mode;
  focus: Focus;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const pinsRef = useRef(pins);
  const onSelectRef = useRef(onSelect);
  pinsRef.current = pins;
  onSelectRef.current = onSelect;
  /** Icon ids already registered with the map (survives pin refilters). */
  const readyIcons = useRef<Set<string>>(new Set());
  /** Logos we tried and couldn't use — never retried, so a broken URL is cheap. */
  const failedIcons = useRef<Set<string>>(new Set());
  const syncLogoIconsRef = useRef<() => Promise<void>>(async () => {});

  /**
   * Register a map image for every pin that has a logo, then re-push the source
   * data so those features flip from the dot layer to the logo layer.
   */
  syncLogoIconsRef.current = async () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const todo = pinsRef.current.filter((p) => {
      if (!p.logoUrl) return false;
      const id = logoIconId(p.id);
      return !readyIcons.current.has(id) && !failedIcons.current.has(id);
    });
    if (!todo.length) return;

    let added = false;
    await Promise.all(
      todo.map(async (p) => {
        const id = logoIconId(p.id);
        const data = await buildLogoIcon(p.logoUrl!, KIND_META[p.kind].color);
        if (!mapRef.current) return;
        if (!data) {
          failedIcons.current.add(id); // fall back to the coloured dot
          return;
        }
        try {
          if (!map.hasImage(id)) map.addImage(id, data, { pixelRatio: 2 });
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

  // (Re)create the map when the base style (mode) changes.
  useEffect(() => {
    let cancelled = false;
    readyRef.current = false;
    (async () => {
      const maplibre = (await import("maplibre-gl")).default;
      if (cancelled || !containerRef.current) return;

      const map = new maplibre.Map({
        container: containerRef.current,
        style: STYLES[mode],
        center: [focus?.lng ?? 78.9, focus?.lat ?? 22.5],
        zoom: focus?.zoom ?? 4.1,
        maxZoom: 18,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");

      map.on("load", () => {
        if (cancelled) return;
        map.addSource("biz", { type: "geojson", data: featureCollection(pinsRef.current, readyIcons.current), cluster: true, clusterMaxZoom: 11, clusterRadius: 46 });

        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "biz",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#2563EB",
            "circle-opacity": 0.85,
            "circle-radius": ["step", ["get", "point_count"], 16, 5, 22, 15, 30],
            "circle-stroke-width": 3,
            "circle-stroke-color": "#ffffff",
          },
        });
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "biz",
          filter: ["has", "point_count"],
          layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Open Sans Semibold"], "text-size": 13 },
          paint: { "text-color": "#ffffff" },
        });
        // Dot pins — only for businesses without a usable logo.
        map.addLayer({
          id: "point",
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
        // Logo pins — the business's own mark, drawn as a circular badge.
        map.addLayer({
          id: "point-logo",
          type: "symbol",
          source: "biz",
          filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "icon"], ""]],
          layout: {
            "icon-image": ["get", "icon"],
            /* 96px @2x = 48px base; 0.75 ≈ 36px so the mark is actually legible. */
            "icon-size": 0.75,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        map.addLayer({
          id: "point-selected",
          type: "circle",
          source: "biz",
          filter: ["==", ["get", "id"], selectedId ?? "__none__"],
          paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 15, "circle-stroke-width": 3, "circle-stroke-color": ["get", "color"] },
        });

        for (const layer of ["point", "point-logo"]) {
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
            if (geom.type === "Point") map.easeTo({ center: geom.coordinates as [number, number], zoom });
          } catch {
            /* ignore */
          }
        });
        for (const layer of ["point", "point-logo", "clusters"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }
        readyRef.current = true;
        void syncLogoIconsRef.current();
      });
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      // Images die with the map — forget them, or features would point at
      // icon ids the new map has never registered and render nothing.
      readyIcons.current.clear();
      failedIcons.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Update data when the filtered pins change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("biz") as GeoJSONSource | undefined;
    src?.setData(featureCollection(pins, readyIcons.current));
    // New businesses in view may bring logos we haven't registered yet.
    void syncLogoIconsRef.current();
  }, [pins]);

  // Highlight the selected pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getLayer("point-selected")) return;
    map.setFilter("point-selected", ["==", ["get", "id"], selectedId ?? "__none__"]);
  }, [selectedId]);

  // Fly to a focus point (search / list click / recenter).
  useEffect(() => {
    if (!focus) return;
    mapRef.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 10, speed: 1.4 });
  }, [focus]);

  return <div ref={containerRef} className="h-full w-full" />;
}
