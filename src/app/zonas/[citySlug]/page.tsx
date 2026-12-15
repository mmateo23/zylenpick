import type { Metadata } from "next";
import { notFound } from "next/navigation";

import Link from "next/link";
import { ArrowUpRight, Compass, Map, Store, Utensils } from "lucide-react";
import { SiteHeader } from "@/components/layout/site-header";
import { ZylenPickFooter } from "@/components/layout/zylenpick-footer";
import { MarketCover } from "@/components/venues/market-cover";
import { CommercialPhoto } from "@/components/design-system/merchant-media";
import { getPublishedMapPlaces } from "@/features/map-places/services/map-places-service";
import { getPlacePresentation } from "@/features/map-places/presentation";
import styles from "@/components/venues/venue-profile.module.css";
import { CityPreferenceSync } from "@/components/location/city-preference-sync";
import { CityLocalStructuredData } from "@/components/seo/local-seo-structured-data";
import {
  getCityBySlug,
  getHomeShowcase,
  getVenuesByCitySlug,
} from "@/features/venues/services/venues-service";
import { getMenuItemDisplayImage } from "@/features/venues/menu-item-media";
import type { HomeShowcaseItem } from "@/features/venues/types";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getBaseMetadata } from "@/lib/seo";


export const revalidate = 3600;

const talaveraHeroImageSrc = "/home/zonas/talavera-poster-local.webp";

type CityVenuesPageProps = {
  params: Promise<{
    citySlug: string;
  }>;
};

function dedupeItems(items: HomeShowcaseItem[]) {
  const seen = new Set<string>();
  const dedupedItems: HomeShowcaseItem[] = [];

  for (const item of items) {
    const imageUrl = getMenuItemDisplayImage(item.name, item.imageUrl);

    if (seen.has(item.id) || !imageUrl) {
      continue;
    }

    seen.add(item.id);
    dedupedItems.push({ ...item, imageUrl });
  }

  return dedupedItems;
}

export async function generateMetadata(props: CityVenuesPageProps): Promise<Metadata> {
  const params = await props.params;
  const city = await getCityBySlug(params.citySlug);

  if (!city) {
    return getBaseMetadata({
      title: "Zonas con locales cercanos",
      description:
        "Explora ciudades y zonas activas para descubrir productos y platos destacados de locales cercanos para recoger.",
      path: `/zonas/${params.citySlug}`,
    });
  }

  return getBaseMetadata({
    title: `${city.name} · Comercios, gastronomía y cultura`,
    description: `Descubre los comercios, platos y lugares de interés de ${city.name} en Pickyalo.`,
    path: `/zonas/${city.slug}`,
    image: city.heroImageUrl ?? "/icons/pickyalo-app.svg?v=1",
  });
}

export default async function CityVenuesPage(props: CityVenuesPageProps) {
  const params = await props.params;
  const city = isSupabaseConfigured()
    ? await getCityBySlug(params.citySlug)
    : null;

  if (!city) {
    notFound();
  }

  const [showcase, venues, mapPlaces] = await Promise.all([
    getHomeShowcase().catch(() => null),
    getVenuesByCitySlug(city.slug),
    getPublishedMapPlaces().catch(() => []),
  ]);
  const items = dedupeItems([
    ...(showcase?.featuredItems ?? []),
    ...(showcase?.latestItems ?? []),
  ]).filter(item => item.venue.citySlug === city.slug).slice(0, 4);
  const cityPlaces = mapPlaces.filter(place => place.city.slug === city.slug);
  const highlights = cityPlaces.filter(place => getPlacePresentation(place) !== "essential");
  const places = [...highlights.filter(place => place.coverImageUrl), ...highlights.filter(place => !place.coverImageUrl)].slice(0, 3);
  const mapHref = cityPlaces[0] ? "/mapa?lugar=" + encodeURIComponent(cityPlaces[0].slug) : "/mapa";

  return <div className={`public-light-theme pickyalo-public-canvas ${styles.page}`}>
    <SiteHeader/>
    <CityPreferenceSync city={{ slug: city.slug, name: city.name }}/>
    <CityLocalStructuredData city={city} venues={venues}/>
    <main className={styles.shell}>
      <Link href="/zonas" className={styles.back}>Todas las zonas <ArrowUpRight size={15} aria-hidden="true"/></Link>
      <MarketCover title={city.name} context={city.region ?? "Descubre la ciudad"}
        photo={city.heroImageUrl ?? (city.slug === "talavera-de-la-reina" ? talaveraHeroImageSrc : null)}
        imageAlt={`Vista de ${city.name}`}>
        <nav className={styles.profileActions} aria-label="Explorar la ciudad">
          <a className={styles.coverPrimary} href="#locales"><Store size={17} aria-hidden="true"/> Locales</a>
          {items.length > 0 && <a className={styles.coverSecondary} href="#saborea"><Utensils size={17} aria-hidden="true"/> Saborea</a>}
          {places.length > 0 && <a className={styles.coverSecondary} href="#lugares"><Compass size={17} aria-hidden="true"/> Lugares</a>}
          <Link className={styles.coverSecondary} href={mapHref}><Map size={17} aria-hidden="true"/> Mapa</Link>
        </nav>
      </MarketCover>
      <section id="locales" className={styles.citySection} aria-labelledby="zone-locals">
        <h2 id="zone-locals">Comercios locales</h2>
        {venues.length > 0 ? <ul className={styles.localList}>
          {venues.map(venue => <li key={venue.id}><Link href={`/zonas/${city.slug}/venues/${venue.slug}`}>
            <span className={styles.localImage}>{venue.coverUrl ? <CommercialPhoto src={venue.coverUrl}/> : <Store size={23} aria-hidden="true"/>}</span>
            <span className={styles.localCaption}>
              <span><strong>{venue.name}</strong>{venue.address && <small>{venue.address}</small>}</span>
              <ArrowUpRight size={18} aria-hidden="true"/>
            </span>
          </Link></li>)}
        </ul> : <p>Aún no hay comercios publicados en esta zona.</p>}
      </section>
      {items.length > 0 && <section id="saborea" className={styles.citySection} aria-labelledby="zone-food">
        <h2 id="zone-food">Saborea</h2>
        <div className={styles.cityGallery}>{items.map(item => <Link key={item.id} href={`/zonas/${city.slug}/venues/${item.venue.slug}#plato-${item.id}`}>
          <div><CommercialPhoto src={item.imageUrl!}/></div>
          <strong>{item.name}</strong><small>{item.venue.name}</small>
        </Link>)}</div>
      </section>}
      {places.length > 0 && <section id="lugares" className={styles.citySection} aria-labelledby="zone-places">
        <h2 id="zone-places">Cultura y lugares</h2>
        <div className={styles.cityGallery}>{places.map(place => <Link key={place.id} href={`/mapa?lugar=${encodeURIComponent(place.slug)}`}>
          <div>{place.coverImageUrl ? <CommercialPhoto src={place.coverImageUrl}/> : <Compass size={24} aria-hidden="true"/>}</div>
          <strong>{place.name}</strong><small>Ver en el mapa</small>
        </Link>)}</div>
      </section>}
    </main>
    <ZylenPickFooter theme="light"/>
  </div>;
}
