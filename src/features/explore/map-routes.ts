import type { PublicExploreMapEntry } from "@/features/explore/types";
import type { PublicMapPlace } from "@/features/map-places/types";

export type ExploreMapRoute = {
  slug: string;
  name: string;
  stops: { position: number; slug: string; title: string; imageUrl: string; place: PublicMapPlace }[];
};

export function collectExploreMapRoutes(entries: PublicExploreMapEntry[], places: PublicMapPlace[]): ExploreMapRoute[] {
  const placesById = new Map(places.map((place) => [place.id, place]));
  const routes = new Map<string, ExploreMapRoute>();
  for (const entry of entries) {
    const place = placesById.get(entry.mapPlaceId);
    if (!place) continue;
    const route = routes.get(entry.routeSlug) ?? { slug: entry.routeSlug, name: entry.routeName, stops: [] };
    route.stops.push({
      position: entry.position, slug: entry.pointSlug, title: entry.pointTitle, imageUrl: entry.imageUrl,
      place: {
        ...place,
        explore: {
          routeSlug: entry.routeSlug, routeName: entry.routeName, position: entry.position,
          pointSlug: entry.pointSlug, pointTitle: entry.pointTitle, publicToken: entry.publicToken,
        },
      },
    });
    routes.set(route.slug, route);
  }
  return Array.from(routes.values()).map((route) => ({
    ...route,
    stops: route.stops.sort((first, second) => first.position - second.position),
  }));
}
