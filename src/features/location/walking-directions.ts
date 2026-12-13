import type { UserLocation } from "./browser-location";

type RoutePoint = [number, number];

export type WalkingRoute = {
  coordinates: RoutePoint[];
  distance: number;
  duration: number;
};

function isRoutePoint(value: unknown): value is RoutePoint {
  return Array.isArray(value) && value.length === 2 &&
    Number.isFinite(value[0]) && Math.abs(value[0]) <= 180 &&
    Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;
}

export async function fetchWalkingRoute(
  token: string,
  origin: UserLocation,
  destination: UserLocation,
  signal: AbortSignal,
): Promise<WalkingRoute | null> {
  const coordinates = [origin, destination].map(({ longitude, latitude }) => [longitude, latitude]);
  if (!coordinates.every(isRoutePoint)) throw new Error("Coordenadas inválidas.");
  const params = new URLSearchParams({
    access_token: token,
    geometries: "geojson",
    overview: "simplified",
    steps: "false",
  });
  const response = await fetch(
    `https://api.mapbox.com/directions/v5/mapbox/walking/${coordinates.join(";")}?${params}`,
    { signal, cache: "no-store" },
  );
  const result = await response.json();
  if (result.code === "NoRoute" || result.code === "NoSegment") return null;
  const route = result.routes?.[0];
  if (!response.ok || result.code !== "Ok" || !route ||
    !Number.isFinite(route.distance) || route.distance < 0 ||
    !Number.isFinite(route.duration) || route.duration < 0 ||
    route.geometry?.type !== "LineString" ||
    !Array.isArray(route.geometry.coordinates) || route.geometry.coordinates.length < 2 ||
    !route.geometry.coordinates.every(isRoutePoint)) {
    throw new Error("No se pudo calcular la ruta a pie.");
  }
  return { coordinates: route.geometry.coordinates, distance: route.distance, duration: route.duration };
}
