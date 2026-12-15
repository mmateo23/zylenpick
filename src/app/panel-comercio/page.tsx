import Link from "next/link";
import { ArrowUpRight, Clock3, CreditCard, MapPin, Monitor, QrCode, Utensils, Wallet } from "lucide-react";
import { Badge } from "@/components/design-system";
import { CommercialPhoto, MerchantMark } from "@/components/design-system/merchant-media";
import { AccessState, BusinessBar, BusinessNav, businessHref, type Section } from "@/components/business/business-shell";
import { BusinessHours, BusinessMenu } from "@/components/business/business-editors";
import { LinkTools } from "@/components/business/link-tools";
import s from "@/components/business/business.module.css";
import { businessAccess } from "@/features/venues/services/business";
import { BusinessCatalogueSetupRequired, businessCatalogueCommand } from "@/features/venues/services/business-catalogue";
import { businessCatalogue } from "@/features/venues/services/commerce-display";
import { formatOpeningHoursDay, getVenueOpeningStatus, hasOpeningHoursData } from "@/features/venues/opening-hours";
import { qrDestination } from "@/features/venues/commercial";
import { CardSetupRequired, getCardPanel } from "@/features/card/service";
import { cardAvailability } from "@/features/card/config";
import { screenCommand } from "@/features/screen/service";
import type { ScreenPanel } from "@/features/screen/model";
import { getNoIndexMetadata, getSiteUrl } from "@/lib/seo";
import { isSiteGateEnabled } from "@/lib/site-access";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({ title: "Pickyalo Business", description: "Gestión del establecimiento y sus canales." });

export default async function MerchantPage({ searchParams }: { searchParams: Promise<{ local?: string; vista?: string }> }) {
  const query = await searchParams;
  const access = await businessAccess(query.local);
  if (access.state !== "ready") return <AccessState access={access}/>;
  const { venue, actor } = access;
  const view = query.vista;
  const current: Section = view === "negocio" || view === "productos" || view === "link" || view === "configuracion" ? view : "inicio";
  const [managed, card, screen] = await Promise.all([
    businessCatalogueCommand(actor, venue.id).catch((error: unknown) =>
      error instanceof BusinessCatalogueSetupRequired ? "setup" as const : "error" as const),
    current === "inicio" ? getCardPanel(actor, venue.id).catch((error: unknown) =>
      error instanceof CardSetupRequired ? "setup" as const : undefined) : undefined,
    current === "inicio" ? screenCommand(actor, venue.id, "read").catch(() => undefined) as
      Promise<ScreenPanel | null | undefined> : undefined,
  ]);
  if (managed === null) return <AccessState access={{ state: "denied" }}/>;
  const fallback = managed === "setup" ? await businessCatalogue(venue.id, 6).catch(() => undefined) : undefined;
  const catalogue = typeof managed !== "string" ? managed : null;
  const published = catalogue?.isPublished ?? Boolean(fallback);
  const city = catalogue?.cityName ?? fallback?.city;
  const href = published && catalogue?.citySlug
    ? `/zonas/${encodeURIComponent(catalogue.citySlug)}/venues/${encodeURIComponent(catalogue.slug)}`
    : fallback?.href;
  const url = published && (catalogue?.qr ?? fallback?.qr) ? qrDestination(getSiteUrl(), catalogue?.slug ?? venue.slug) : null;
  const availability = cardAvailability();
  const channels = [
    { key: "card", title: "Pickya Card", icon: CreditCard, status: card === "setup" ? "Configuración pendiente" :
      card === undefined ? "No disponible" : card === null ? "Sin acceso" :
      card.card?.active ? published ? "Publicada" : "Ficha sin publicar" : card.card ? "Borrador" : "Sin configurar" },
    { key: "screen", title: "Pickya Screen", icon: Monitor, status: screen === undefined ? "No disponible" :
      screen === null ? "Sin acceso" : screen.paired ? "Vinculada" : "Por vincular" },
    { key: "wallet", title: "Pickya Wallet", icon: Wallet, status: availability.apple || availability.google ? "Vista previa" : "Modo demostración" },
    { key: "link", title: "Pickya QR", icon: QrCode, status: url ? "Disponible" : "Sin activar" },
  ] as const;
  const cover = catalogue?.cover ?? fallback?.cover;
  const available = catalogue?.items.filter(item => item.isAvailable).length;
  const opening = catalogue && getVenueOpeningStatus(catalogue.openingHours, catalogue.manualOpenStatus);
  const knownHours = catalogue && hasOpeningHoursData(catalogue.openingHours);
  const openingLabel = opening && (knownHours || opening.source === "manual") ? opening.label : "Horario sin confirmar";
  const today = opening && catalogue && knownHours ? formatOpeningHoursDay(catalogue.openingHours[opening.dayKey]) : undefined;
  const activeChannels = [
    ...(published && typeof card === "object" && card?.card?.active ? ["Card"] : []),
    ...(screen?.active && screen.paired ? ["Screen"] : []),
    ...(url ? ["QR"] : []),
  ];
  const channelsKnown = Boolean(catalogue && typeof card === "object" && card && screen);
  const status = managed === "error" ? "Error de lectura" : published ? "Ficha publicada" : "Ficha sin publicar";

  return <main className={s.shell}>
    <BusinessBar access={access} home />
    <div className={s.identity}><MerchantMark name={venue.name} logo={catalogue?.logo ?? fallback?.logo}/>
      <div><small>Pickyalo Business{city ? " · " + city : ""}</small><h1>{venue.name}</h1></div>
      {href && <Link className={s.previewLink} href={href}>Ver ficha pública <ArrowUpRight size={17} aria-hidden="true"/></Link>}
    </div>
    <div className={s.layout}>
      <BusinessNav access={access} current={current}/>
      <section className={s.content} aria-label="Gestión del comercio">
        {managed === "error" && <div className={s.notice} role="status">No se pudo leer el comercio. <Link href={businessHref(venue.id, current)}>Reintentar</Link></div>}
        {managed === "setup" && current !== "configuracion" &&
          <p className={s.notice} role="status">La edición de carta y horarios está pendiente de configuración.</p>}
        {current === "inicio" && <>
          <div className={s.sectionHeading}><h2>Inicio</h2></div>
          <dl className={s.operations} aria-label="Resumen operativo">
            <div><dt>Productos disponibles</dt><dd>{available ?? "—"}</dd></div>
            <div><dt>Productos agotados</dt><dd>{catalogue && available !== undefined ? catalogue.items.length - available : "—"}</dd></div>
            <div><dt>Publicación</dt><dd>{managed === "setup" && fallback === undefined ? "Sin confirmar" : status}</dd></div>
            <div><dt>Horario</dt><dd>{openingLabel}{today && <small>Hoy · {today}</small>}
              {opening?.source === "manual" && <small>Estado manual</small>}</dd></div>
            <div><dt>Servicios activos</dt><dd>{activeChannels.join(" · ") || (channelsKnown ? "Ninguno" : "Sin confirmar")}
              {!channelsKnown && activeChannels.length > 0 && <small>Otros estados sin confirmar</small>}</dd></div>
          </dl>
          <div className={s.quick}>
            <Link href={businessHref(venue.id, "productos")}><Utensils size={21} aria-hidden="true"/>
              <span><strong>Gestionar carta</strong><small>{available === undefined ? "Precios y disponibilidad" : available + " disponibles"}</small></span></Link>
            <Link href={businessHref(venue.id, "negocio") + "#business-hours"}><Clock3 size={21} aria-hidden="true"/>
              <span><strong>Revisar horario</strong><small>Editar horario semanal</small></span></Link>
          </div>
          <h3>Canales del comercio</h3>
          <div className={s.channels}>{channels.map(({ key, title, icon: Icon, status: channelStatus }) =>
            <Link key={key} href={businessHref(venue.id, key)}>
              <Icon size={20} aria-hidden="true"/><span><strong>{title}</strong><small>{channelStatus}</small></span>
              <ArrowUpRight size={17} aria-hidden="true"/>
            </Link>)}</div>
        </>}
        {current === "negocio" && <>
          <div className={s.sectionHeading}><h2>Mi establecimiento</h2><Badge tone={published ? "success" : "neutral"} size="sm">{status}</Badge></div>
          {cover && <div className={s.cover}><CommercialPhoto src={cover} priority/></div>}
          {(catalogue?.address || fallback?.address || city) && <p className={s.location}>
            <MapPin size={16} aria-hidden="true"/>{catalogue?.address ?? fallback?.address ?? city}
          </p>}
          {catalogue && <BusinessHours key={venue.id} initial={catalogue}/>}
        </>}
        {current === "productos" && (catalogue ? <BusinessMenu key={venue.id} initial={catalogue}/> : <>
          <h2>Mi carta</h2>
          {fallback?.products.map(item => <Link className={s.product} key={item.id} href={fallback.href + "#plato-" + item.id}>
            <span>{item.name}</span>{item.price && <strong>{item.price}</strong>}<ArrowUpRight size={16} aria-hidden="true"/>
          </Link>)}
        </>)}
        {current === "link" && <>
          <h2>Pickya QR</h2>
          {url ? <><LinkTools key={url} url={url} name={venue.name}/>
            {isSiteGateEnabled() && <p className={s.hint}>La puerta del piloto pedirá la clave al abrir el QR.</p>}</> :
            <p>{managed === "error" ? "No se pudo comprobar el estado del QR." : "El QR se activa desde administración cuando la ficha está publicada."}</p>}
        </>}
        {current === "configuracion" && <>
          <h2>Configuración</h2>
          <dl className={s.settings}><div><dt>Permiso en este comercio</dt><dd>{venue.membershipRole === "owner" ? "Propietario" : "Gestor"}</dd></div>
            {city && <div><dt>Localidad</dt><dd>{city}</dd></div>}
            {catalogue?.phone && <div><dt>Teléfono de la ficha</dt><dd>{catalogue.phone}</dd></div>}</dl>
          <p>La identidad de la ficha y los accesos del equipo se gestionan con Pickyalo.</p>
          <Link className={s.primary} href="/cuenta">Gestionar mi cuenta</Link>
        </>}
      </section>
    </div>
  </main>;
}
