import type { Map as MapboxMap, Marker } from "mapbox-gl";
import type { PublicMapPlace } from "@/features/map-places/types";

type MarkerEntry = { marker: Marker; place: PublicMapPlace };

export function getLandmarkImage(place: PublicMapPlace) {
  if (place.markerImageEnabled === true) return place.markerImageUrl ?? null;
  if (place.markerImageEnabled === false) return null;
  if (place.city.slug === "talavera-de-la-reina" && place.slug === "letras-de-talavera") {
    return "/home/zonas/badges/talavera_tile_letters.png";
  }
  return null;
}

export function hideLandmark(marker: Marker) {
  delete marker.getElement().dataset.landmark;
}

function syncLandmark(marker: Marker, url: string | null, show: boolean) {
  const element = marker.getElement();
  if ((url ?? undefined) !== element.dataset.landmarkUrl) {
    element.querySelector(".urban-landmark-art")?.remove();
    delete element.dataset.landmarkReady;
    delete element.dataset.landmarkRequested;
    if (url) element.dataset.landmarkUrl = url;
    else delete element.dataset.landmarkUrl;
  }
  if (!show || !url) {
    hideLandmark(marker);
    return;
  }
  element.dataset.landmark = "true";
  if (element.dataset.landmarkRequested) return;
  element.dataset.landmarkRequested = "true";

  const image = new Image();
  image.className = "urban-landmark-art";
  image.alt = "";
  image.decoding = "async";
  image.onload = () => {
    if (image.parentElement === element) element.dataset.landmarkReady = "true";
  };
  image.onerror = () => image.remove();
  element.append(image);
  image.src = url;
}

export function refreshLandmarkMarkers(map: MapboxMap, entries: MarkerEntry[], selected?: string) {
  const zoom = map.getZoom();
  if (zoom < 15.6 || map.isMoving()) {
    for (const { marker } of entries) hideLandmark(marker);
    return;
  }
  if (!entries.some(({ place, marker }) => getLandmarkImage(place) || marker.getElement().dataset.landmarkUrl)) return;
  const canvas = map.getCanvas();
  const locations = entries.map((entry) => ({ ...entry, anchor: map.project(entry.marker.getLngLat()) }));
  for (const { marker, place, anchor } of locations) {
    const url = getLandmarkImage(place);
    const closeEnough = zoom >= 16 || (place.id === selected && zoom >= 15.6);
    const withinView = anchor.x >= 60 && anchor.x <= canvas.clientWidth - 60 && anchor.y >= 108;
    const overlaps = closeEnough && url && locations.some((other) =>
      other.place.id !== place.id && Math.abs(other.anchor.x - anchor.x) < 70 &&
      other.anchor.y > anchor.y - 115 && other.anchor.y < anchor.y + 22);
    syncLandmark(marker, url, closeEnough && withinView && !overlaps && !marker.getElement().dataset.separated);
  }
}
