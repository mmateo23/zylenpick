import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Clock3, MapPin } from "lucide-react";
import { MarketCover } from "@/components/venues/market-cover";
import { MerchantMark } from "@/components/design-system/merchant-media";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PlatoHashViewTracker } from "@/components/analytics/plato-hash-view-tracker";
import { VenueViewTracker } from "@/components/analytics/venue-view-tracker";
import { SiteHeader } from "@/components/layout/site-header";
import { ZylenPickFooter } from "@/components/layout/zylenpick-footer";
import { CityPreferenceSync } from "@/components/location/city-preference-sync";
import { VenueLocalStructuredData } from "@/components/seo/local-seo-structured-data";
import { MenuItemGalleryCard } from "@/components/venues/menu-item-gallery-card";
import { VenueWrittenMenu } from "@/components/venues/venue-written-menu";
import { getSiteFunnelSettings } from "@/features/funnel/services/site-funnel-service";
import { VenueLocalInformation } from "@/components/venues/venue-local-information";
import { VenueOpeningHours } from "@/components/venues/venue-opening-hours";
import { VenueOpeningStatusBadge } from "@/components/venues/venue-opening-status-badge";
import { VerifiedVenueBadge } from "@/components/venues/verified-venue-badge";
import { getVenueOpeningStatus } from "@/features/venues/opening-hours";
import { getVenueDetails } from "@/features/venues/services/venues-service";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getBaseMetadata } from "@/lib/seo";

import styles from "@/components/venues/venue-profile.module.css";

export const revalidate = 1800;

type VenuePageProps = {
  params: Promise<{
    citySlug: string;
    venueSlug: string;
  }>;
};

export async function generateMetadata(props: VenuePageProps): Promise<Metadata> {
  const params = await props.params;
  const venue = await getVenueDetails(params.citySlug, params.venueSlug);
  if (!venue) {
    return getBaseMetadata({
      title: "Local cercano",
      description:
        "Descubre qué prepara este local, consulta cuándo abre y encuentra cómo llegar para recoger.",
      path: `/zonas/${params.citySlug}/venues/${params.venueSlug}`,
    });
  }

  return getBaseMetadata({
    title: `${venue.name} en ${venue.city.name}: qué probar y cómo recoger`,
    description: `Descubre qué prepara ${venue.name}, consulta su horario y encuentra cómo llegar para recoger en ${venue.city.name}.`,
    path: `/zonas/${venue.city.slug}/venues/${venue.slug}`,
    image: venue.coverUrl ?? venue.logoUrl ?? "/icons/pickyalo-app.svg?v=1",
  });
}

export default async function VenuePage(props: VenuePageProps) {
  const params = await props.params;
  if (!isSupabaseConfigured()) {
    return (
      <div className={`public-light-theme ${styles.page}`}>
        <SiteHeader />
        <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-6 sm:py-10 lg:px-8">
          <section className="rounded-[1.8rem] border border-dashed border-accent/45 bg-surface-muted p-8 shadow-[var(--soft-shadow)] ring-1 ring-accent-soft backdrop-blur-xl">
            <p className="text-lg font-semibold text-text-primary">
              Supabase no está configurado.
            </p>
            <p className="mt-3 text-sm leading-6 text-text-secondary">
              Esta ruta necesita acceso a Supabase para mostrar el local y su
              menú.
            </p>
          </section>
        </main>
      </div>
    );
  }

  const [venue, settings] = await Promise.all([getVenueDetails(params.citySlug, params.venueSlug), getSiteFunnelSettings()]);

  if (!venue) {
    notFound();
  }

  const openingStatus = getVenueOpeningStatus(venue.openingHours, venue.manualOpenStatus);
  const writtenOnly = settings.platos.discovery?.venues[venue.id]?.menu === "written";
  const visualItems = writtenOnly ? [] : venue.menuItems.filter(item => item.imageUrl);
  const writtenItems = writtenOnly ? venue.menuItems : venue.menuItems.filter(item => !item.imageUrl);

  const categories = new Map<string, typeof visualItems>();
  for (const item of visualItems) {
    const category = item.categoryName?.trim() || "Otros productos";
    const group = categories.get(category) ?? [];
    group.push(item);
    categories.set(category, group);
  }

  const cartVenue = {
    id: venue.id,
    slug: venue.slug,
    name: venue.name,
    citySlug: venue.city.slug,
    cityName: venue.city.name,
    address: venue.address,
    coverUrl: venue.coverUrl,
    email: venue.email,
    phone: venue.phone,
    pickupEtaMin: venue.pickupEtaMin,
    pricesVisible: venue.pricesVisible,
  };
  return (
    <div className={`public-light-theme pickyalo-public-canvas ${styles.page}`}>
      <SiteHeader />
      <CityPreferenceSync
        city={{ slug: venue.city.slug, name: venue.city.name }}
      />
      <VenueLocalStructuredData venue={venue} />
      <VenueViewTracker
        citySlug={venue.city.slug}
        cityName={venue.city.name}
        venueId={venue.id}
        venueSlug={venue.slug}
        venueName={venue.name}
      />
      <PlatoHashViewTracker
        citySlug={venue.city.slug}
        venueId={venue.id}
        venueSlug={venue.slug}
        venueName={venue.name}
        pricesVisible={venue.pricesVisible}
        items={venue.menuItems.map((item) => ({
          id: item.id,
          name: item.name,
          priceAmount: item.priceAmount,
          currency: item.currency,
          priceDisplayMode: item.priceDisplayMode,
          priceDisplayText: item.priceDisplayText,
          categoryName: item.categoryName,
        }))}
      />

      <main className={styles.shell}>
        <Link href={`/zonas/${venue.city.slug}`} className={styles.back}>
          <ArrowLeft size={16} aria-hidden="true" /> {venue.city.name}
        </Link>

        <MarketCover title={venue.name} context={venue.city.name}
          photo={venue.coverUrl ?? visualItems[0]?.imageUrl}
          imageAlt={venue.coverUrl ? `Vista de ${venue.name}` : visualItems[0]?.name ?? ""}
          mark={<MerchantMark name={venue.name} logo={venue.logoUrl}/>}>
          <div className={styles.profileMeta}>
            <VenueOpeningStatusBadge openingHours={venue.openingHours} initialStatus={openingStatus} />
            <VerifiedVenueBadge isVerified={venue.isVerified} subscriptionActive={venue.subscriptionActive} withLabel />
            {venue.pickupEtaMin ? <span><Clock3 size={15} aria-hidden="true"/> Recogida en unos {venue.pickupEtaMin} min</span> : null}
          </div>
          <div className={styles.profileActions}>
            {venue.menuItems.length > 0 && <a href="#seleccion" className={styles.coverPrimary}>Ver carta <ArrowRight size={17} aria-hidden="true"/></a>}
            <a href="#informacion" className={styles.coverSecondary}><MapPin size={16} aria-hidden="true"/> Horarios y contacto</a>
          </div>
        </MarketCover>

        <div className={styles.layout} data-has-menu={venue.menuItems.length > 0}>
          <section id="seleccion" className={styles.menu} aria-labelledby="venue-selection-title">
            <div className={styles.sectionHeading}><h2 id="venue-selection-title">La carta</h2></div>
            {Array.from(categories, ([category, items]) => <section key={category} className={styles.category}>
              {categories.size > 1 && <h3 className={styles.categoryHeading}>{category}</h3>}
              <div className={styles.dishGrid}>
              {items.map(item => <MenuItemGalleryCard
                key={item.id} item={item} venue={cartVenue} anchorId={`plato-${item.id}`}
                variant="venueCompact" labels={{ viewDetail: "Detalles y alérgenos", addForPickup: "Añadir" }}
              />)}
              </div></section>)}
            {writtenItems.length ? <div className="mt-7"><VenueWrittenMenu items={writtenItems} pricesVisible={venue.pricesVisible} /></div> : null}
            {!venue.menuItems.length ? <p className={styles.empty}>Conoce el local, consulta sus horarios o contacta para descubrir qué ofrece.</p> : null}
          </section>

          <aside className={styles.sidebar} aria-label="Información del comercio">
            <VenueLocalInformation
              venueSlug={venue.slug} venueName={venue.name} cityName={venue.city.name}
              address={venue.address} phone={venue.phone} email={venue.email} website={venue.website}
              pickupNotes={venue.pickupNotes} pickupEtaMin={venue.pickupEtaMin}
              latitude={venue.latitude} longitude={venue.longitude}
            />
            <VenueOpeningHours openingHours={venue.openingHours} openingStatus={openingStatus} />
            {venue.description ? <section className={styles.about}>
              <h2>Sobre el local</h2>
              <p>{venue.description}</p>
            </section> : null}
          </aside>
        </div>
      </main>
      <ZylenPickFooter theme="light" />
    </div>
  );
}
