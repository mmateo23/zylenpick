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

function syncLandmark(marker: Marker, url: string | null) {
  const element = marker.getElement();
  if ((url ?? undefined) === element.dataset.landmarkUrl) return;
  element.querySelector(".urban-landmark-art")?.remove();
  delete element.dataset.landmarkReady;
  delete element.dataset.landmarkFailed;
  if (!url) {
    delete element.dataset.landmarkUrl;
    delete element.dataset.landmarkSize;
    return;
  }
  element.dataset.landmarkUrl = url;

  const image = new Image();
  image.className = "urban-landmark-art";
  image.alt = "";
  image.decoding = "async";
  image.draggable = false;
  image.onload = () => {
    if (image.parentElement === element) element.dataset.landmarkReady = "true";
  };
  image.onerror = () => {
    if (image.parentElement !== element) return;
    element.dataset.landmarkFailed = "true";
    image.remove();
  };
  element.append(image);
  image.src = url;
}

export function refreshLandmarkMarkers(map: MapboxMap, entries: MarkerEntry[], selected?: string) {
  const landmarks = entries.map((entry) => ({ ...entry, url: getLandmarkImage(entry.place) }));
  if (!landmarks.some(({ marker, url }) => url || marker.getElement().dataset.landmarkUrl)) return;
  const zoom = map.getZoom();
  const canvas = map.getCanvas();
  const locations = landmarks.map((entry) => ({ ...entry, anchor: map.project(entry.marker.getLngLat()) }));
  for (const { marker, place, anchor, url } of locations) {
    syncLandmark(marker, url);
    if (!url) continue;
    const closeEnough = zoom >= 16 || (place.id === selected && zoom >= 15.6);
    const withinView = anchor.x >= 60 && anchor.x <= canvas.clientWidth - 60 && anchor.y >= 108;
    const overlaps = closeEnough && withinView && locations.some((other) =>
      other.place.id !== place.id && Math.abs(other.anchor.x - anchor.x) < (other.url ? 110 : 80) &&
      other.anchor.y > anchor.y - 115 && other.anchor.y < anchor.y + 22);
    marker.getElement().dataset.landmarkSize = closeEnough && withinView && !overlaps ? "large" : "compact";
  }
}
