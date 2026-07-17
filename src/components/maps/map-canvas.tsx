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

function featureCollection(pins: MapPin[]) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      properties: { id: p.id, color: KIND_META[p.kind].color, verified: p.verified ? 1 : 0 },
    })),
  };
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
        map.addSource("biz", { type: "geojson", data: featureCollection(pinsRef.current), cluster: true, clusterMaxZoom: 11, clusterRadius: 46 });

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
        map.addLayer({
          id: "point",
          type: "circle",
          source: "biz",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": ["get", "color"],
            "circle-radius": 8,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#ffffff",
          },
        });
        map.addLayer({
          id: "point-selected",
          type: "circle",
          source: "biz",
          filter: ["==", ["get", "id"], selectedId ?? "__none__"],
          paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 15, "circle-stroke-width": 3, "circle-stroke-color": ["get", "color"] },
        });

        map.on("click", "point", (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) onSelectRef.current(String(id));
        });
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
        for (const layer of ["point", "clusters"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }
        readyRef.current = true;
      });
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Update data when the filtered pins change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("biz") as GeoJSONSource | undefined;
    src?.setData(featureCollection(pins));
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
