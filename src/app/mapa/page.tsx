import type { Metadata } from "next";

import { SiteHeader } from "@/components/layout/site-header";
import { ZylenPickFooter } from "@/components/layout/zylenpick-footer";
import { VenuesMap } from "@/components/venues-map/venues-map";
import { getPublishedExploreMapEntries } from "@/features/explore/services/explore-service";
import { collectExploreMapRoutes } from "@/features/explore/map-routes";
import { getPublishedMapPlaces } from "@/features/map-places/services/map-places-service";
import { getPublishedMapPlaceCategories } from "@/features/map-places/services/map-place-categories-service";
import urban from "@/components/venues-map/urban-guide.module.css";
import { readUrbanDirection } from "@/components/venues-map/urban-directions";
import { pilotCity } from "@/features/cities/identity";
import { getBaseMetadata } from "@/lib/seo";

export const revalidate = 900;

export const metadata: Metadata = getBaseMetadata({
  title: `Mapa de ${pilotCity.name} | Monumentos y servicios útiles`,
  description: `Explora monumentos, parques y lugares de interés de ${pilotCity.name} con Pickyalo.`,
  path: "/mapa",
});

type MapaPageProps = {
  searchParams?: Promise<{
    estilo?: string;
    lugar?: string;
    localizar?: string;
    explora?: string;
    filtro?: string;
    linea?: string;
    direccion?: string;
    desde?: string;
    hasta?: string;
  }>;
};

export default async function MapaPage(props: MapaPageProps) {
  const searchParams = await props.searchParams;
  const direction = readUrbanDirection(searchParams?.estilo);
  const [places, categories, exploreEntries] = await Promise.all([
    getPublishedMapPlaces(),
    getPublishedMapPlaceCategories(),
    getPublishedExploreMapEntries(),
  ]);
  const exploreByPlaceId = new Map(
    exploreEntries.map((entry) => [entry.mapPlaceId, entry]),
  );
  const placesWithExplore = places.map((place) => {
    const entry = exploreByPlaceId.get(place.id);
    return {
      ...place,
      explore: entry
        ? {
            routeSlug: entry.routeSlug,
            routeName: entry.routeName,
            position: entry.position,
            pointSlug: entry.pointSlug,
            pointTitle: entry.pointTitle,
            publicToken: entry.publicToken,
          }
        : null,
    };
  });

  return (
    <div data-direction={direction} className={`public-light-theme pickyalo-public-canvas min-h-screen ${urban.shell}`}>
      <SiteHeader />
      <VenuesMap
        key={direction ?? "v2"}
        direction={direction}
        accessToken={process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? ""}
        venues={[]}
        places={placesWithExplore}
        exploreRoutes={collectExploreMapRoutes(exploreEntries, placesWithExplore)}
        categories={categories}
        cityGuide
        initialPlaceSlug={searchParams?.lugar}
        initialFilter={searchParams?.filtro}
        autoLocate={searchParams?.localizar === "1"}
        initialExploreOnly={searchParams?.explora === "1"}
        discoverTransitStops={false}
        initialTransitLine={searchParams?.linea}
        initialTransitDirection={searchParams?.direccion}
        initialTransitFrom={searchParams?.desde}
        initialTransitTo={searchParams?.hasta}
        withSiteHeader
      />
      <ZylenPickFooter theme="light" />
    </div>
  );
}
