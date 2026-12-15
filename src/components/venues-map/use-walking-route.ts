"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Map as MapboxMap } from "mapbox-gl";
import { readUserLocation, requestUserLocation, type UserLocation } from "@/features/location/browser-location";
import type { PublicMapPlace } from "@/features/map-places/types";
import { fetchWalkingRoute, type WalkingRoute } from "@/features/location/walking-directions";

export type WalkingState = {
  place: PublicMapPlace;
  origin?: UserLocation;
} & (
  | { status: "origin" | "locating" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; route: WalkingRoute }
);

const sourceId = "pickyalo-walking-route";
const casingId = `${sourceId}-casing`;

export function useWalkingRoute(
  mapRef: RefObject<MapboxMap | null>,
  ready: boolean,
  token: string,
  night: boolean,
  onLocate: (origin: UserLocation) => void,
) {
  const [state, setState] = useState<WalkingState | null>(null);
  const operation = useRef<AbortController | null>(null);

  useEffect(() => () => operation.current?.abort(), []);

  const cancel = useCallback(() => {
    operation.current?.abort();
    operation.current = null;
    setState(null);
  }, []);

  async function calculate(place: PublicMapPlace, origin?: UserLocation, useGps = false) {
    operation.current?.abort();
    const request = new AbortController();
    operation.current = request;
    setState({ place, status: useGps ? "locating" : "loading", origin });
    if (useGps) {
      try {
        origin = await requestUserLocation();
      } catch {
        if (!request.signal.aborted) {
          setState({ place, status: "error", message: "No pudimos obtener tu ubicación. Marca el punto de partida en el mapa." });
        }
        return;
      }
    }
    if (!origin || request.signal.aborted) return;
    onLocate(origin);
    setState({ place, origin, status: "loading" });
    const timeout = setTimeout(() => request.abort("walking-timeout"), 12000);
    try {
      const route = await fetchWalkingRoute(token, origin, place, request.signal);
      if (request.signal.aborted) return;
      setState(route
        ? { place, origin, status: "ready", route }
        : { place, origin, status: "error", message: "No encontramos un recorrido a pie desde ese punto." });
    } catch {
      if (!request.signal.aborted || request.signal.reason === "walking-timeout") {
        setState({ place, origin, status: "error", message: "No pudimos calcular el recorrido. Puedes volver a intentarlo." });
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  function start(place: PublicMapPlace) {
    cancel();
    const origin = readUserLocation();
    if (origin) void calculate(place, origin);
    else setState({ place, status: "origin" });
  }

  const route = state?.status === "ready" ? state.route : null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !route) return;
    const geometry: GeoJSON.LineString = { type: "LineString", coordinates: route.coordinates };
    const isCurrentMap = () => mapRef.current === map;
    // Keep the pedestrian geometry separate from the bus overlay and POI markers.
    function draw() {
      if (!map || !isCurrentMap() || !map.getStyle()) return;
      if (!map.getSource(sourceId)) map.addSource(sourceId, { type: "geojson", data: geometry });
      // Draw over the base style, including street casings, buildings and satellite imagery.
      if (!map.getLayer(casingId)) map.addLayer({ id: casingId, type: "line", source: sourceId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-width": 11, "line-color": "#fff7e8", "line-emissive-strength": 1 } });
      if (!map.getLayer(sourceId)) map.addLayer({ id: sourceId, type: "line", source: sourceId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-width": 7, "line-color": night ? "#5f1429" : "#741314", "line-emissive-strength": 1 } });
    }
    draw();
    map.on("style.load", draw);
    return () => {
      // The map's own cleanup may already have removed the style.
      if (!isCurrentMap()) return;
      map.off("style.load", draw);
      if (!map.getStyle()) return;
      if (map.getLayer(sourceId)) map.removeLayer(sourceId);
      if (map.getLayer(casingId)) map.removeLayer(casingId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [mapRef, ready, route, night]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !route) return;
    const [first, ...rest] = route.coordinates;
    const bounds: [number, number, number, number] = [...first, ...first];
    for (const [longitude, latitude] of rest) {
      bounds[0] = Math.min(bounds[0], longitude);
      bounds[1] = Math.min(bounds[1], latitude);
      bounds[2] = Math.max(bounds[2], longitude);
      bounds[3] = Math.max(bounds[3], latitude);
    }
    const compact = map.getContainer().clientHeight < 540;
    const horizontal = map.getContainer().clientWidth < 480 ? 30 : 60;
    map.fitBounds(bounds, { padding: { top: compact ? 55 : 105, bottom: compact ? 95 : 215, left: horizontal, right: horizontal },
      maxZoom: 17, pitch: 0, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650 });
  }, [mapRef, ready, route]);

  return { state, start, calculate, cancel };
}
