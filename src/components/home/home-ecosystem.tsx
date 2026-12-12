import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, CalendarDays, Compass, MapPin, Store, Utensils } from "lucide-react";
import { useState } from "react";

import { matchesHomePeriod, type HomeResult } from "./home-discovery-model";
import { HomePocketMap } from "./home-pocket-map";
import styles from "./home-ecosystem.module.css";

export type HomeMapSpot = {
  id: string;
  title: string;
  category: string;
  href: string;
  latitude: number;
  longitude: number;
};

type Props = {
  items: HomeResult[];
  cityName: string;
  today: string;
  mapSpots?: HomeMapSpot[];
  streetImage?: string;
  archive?: HomeResult;
  mapboxAccessToken: string;
  onNavigate: () => void;
};

const experiences = [
  ["Saborea", "saborea", "/platos"],
  ["Pickya", "pickya", "/platos?modo=locales"],
  ["Hype", "home-local-content", "#home-local-content"],
  ["Explora", "explora", "/mapa?explora=1"],
  ["Vívelo", "vivelo", "/eventos"],
  ["Mapa", "mapa", "/mapa"],
] as const;

const dateFormat = new Intl.DateTimeFormat("es-ES", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

function Photo({ src, sizes, fallback: Icon = Compass }: {
  src?: string | null;
  sizes: string;
  fallback?: typeof Compass;
}) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <Image src={src} alt="" fill sizes={sizes} onError={() => setFailed(true)} />
    : <Icon size={64} strokeWidth={1} aria-hidden="true" />;
}

export function HomeEcosystem({ items, cityName, today, mapSpots = [], streetImage, archive, mapboxAccessToken, onNavigate }: Props) {
  const dish = items.find((item) => item.kind === "product" && item.image) ?? items.find((item) => item.kind === "product");
  const shop = items.find((item) => item.kind === "venue" && item.image && item.title !== dish?.subtitle)
    ?? items.find((item) => item.kind === "venue");
  const places = items.filter((item) => item.path === "descubrir");
  const picturedPlaces = places.filter((item) => item.image);
  const localStory = picturedPlaces[0] ?? places[0];
  const companion = picturedPlaces.find((item) => item.image !== localStory?.image);
  const activeItems = items.filter((item) => matchesHomePeriod(item, "proximos", today));
  const nextEvent = activeItems.find((item) => item.kind === "event");
  const event = nextEvent ?? archive;
  const pick = activeItems.find((item) => item.kind === "campaign") ?? nextEvent ?? localStory ?? dish ?? shop;
  const pickSection = pick && (pick === localStory ? "#explora" : pick === nextEvent ? "#vivelo" : undefined);
  const validSpots = mapSpots.filter((spot) => Number.isFinite(spot.latitude) && Number.isFinite(spot.longitude));
  const pinGroups = Array.from(new Set(validSpots.map((spot) => spot.category)));
  const pins = [
    ...pinGroups.map((category) => validSpots.find((spot) => spot.category === category)!),
    ...validSpots,
  ].filter((spot, index, all) => all.findIndex((other) => other.id === spot.id) === index).slice(0, 7);

  const visiblePins = pins.slice(0, 3);
  const west = Math.min(...visiblePins.map((spot) => spot.longitude));
  const north = Math.max(...visiblePins.map((spot) => spot.latitude));
  const span = Math.max(0.002, Math.max(...visiblePins.map((spot) => spot.longitude)) - west,
    north - Math.min(...visiblePins.map((spot) => spot.latitude)));

  function action(href: string, label: string) {
    return <Link className={styles.cta} href={href} prefetch={false} onClick={onNavigate}>
      <span>{label}</span><ArrowUpRight size={18} aria-hidden="true" />
    </Link>;
  }

  return <div className={styles.ecosystem}>
    <nav className={styles.index} aria-label="Experiencias de Pickyalo">
      {experiences.map(([label, id, href]) => <Link key={id} href={href} prefetch={false} onClick={onNavigate}>{label}</Link>)}
    </nav>

    <section id="saborea" className={styles.saborea} aria-labelledby="saborea-title">
      <figure className={styles.plate}>
        <div className={styles.foodPhoto}><Photo key={dish?.image} src={dish?.image} sizes="(max-width: 680px) 45vw, 460px" fallback={Utensils} /></div>
        {dish && <figcaption>{dish.subtitle}</figcaption>}
      </figure>
      <div className={styles.copy}>
        <p className={styles.label}>Saborea</p>
        <h2 id="saborea-title">¿Qué te <em>apetece?</em></h2>
        <p className={styles.body}>{dish ? <><strong>{dish.title}</strong>. Mira el plato antes de elegir dónde comer.</> : "Descubre qué preparan los locales de la zona."}</p>
        {action("/platos", "Descubrir platos")}
      </div>
    </section>

    <section id="pickya" className={styles.pickya} aria-labelledby="pickya-title">
      <div className={styles.street} aria-hidden="true"><Photo key={streetImage} src={streetImage} sizes="(max-width: 680px) 100vw, 50vw" fallback={Store} /></div>
      {shop && <figure className={styles.shop}>
        <div className={styles.shopPhoto}><Photo key={shop.image} src={shop.image} sizes="320px" fallback={Store} /></div>
        <figcaption>{shop.title}</figcaption>
      </figure>}
      <div className={styles.shopCopy}>
        <p className={styles.label}>Pickya</p>
        <h2 id="pickya-title">¿Quién hay <em>detrás?</em></h2>
        <p className={styles.body}>Conoce los comercios de la zona, qué ofrecen y cómo encontrarlos.</p>
        {action("/platos?modo=locales", "Conocer los locales")}
      </div>
    </section>

    <section id="home-local-content" className={styles.hype} aria-labelledby="hype-title">
      <div><p className={styles.label}>Hype · La selección de Pickyalo</p><h2 id="hype-title">Una pista para <em>hoy.</em></h2></div>
      {pick ? <article className={styles.pick}>
        <div className={styles.slice}><Photo key={pick.image} src={pick.image} sizes="160px" /></div>
        <div><h3>{pick.title}</h3>{pick.subtitle && <p>{pick.subtitle}</p>}
          <Link className={styles.under} href={pickSection ?? pick.href} prefetch={false} onClick={onNavigate}>
            Seguir esta pista {pickSection ? <ArrowDown size={17} aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}
          </Link>
        </div>
      </article> : <div><p>Estamos preparando la selección de esta localidad.</p>{action("/platos?modo=locales", "Conocer los locales")}</div>}
    </section>

    <section id="explora" className={styles.explora} aria-labelledby="explora-title">
      <div className={styles.cultureCopy}>
        <p className={styles.label}>Explora · {cityName}</p>
        <h2 id="explora-title">{localStory?.category === "mural" ? <>La ciudad se lee <em>en azulejos.</em></> : <>La ciudad <em>tiene historia.</em></>}</h2>
        <p className={styles.body}>Abre un punto del mapa y descubre lo que cuenta ese lugar.</p>
        {action("/mapa?explora=1", "Explorar los lugares")}
      </div>
      <figure className={styles.mural}>
        <div className={styles.muralPhoto}><Photo key={localStory?.image} src={localStory?.image} sizes="(max-width: 680px) 95vw, 56vw" /></div>
        {localStory && <figcaption>{localStory.title}</figcaption>}
      </figure>
      {companion && <figure className={styles.detail}>
        <div className={styles.detailPhoto}><Photo key={companion.image} src={companion.image} sizes="260px" /></div>
        <figcaption>{companion.title}</figcaption>
      </figure>}
    </section>

    <section id="vivelo" className={styles.vivelo} aria-labelledby="vivelo-title">
      {event?.startsOn && <div className={styles.date}>
        <span>{nextEvent ? "En la agenda" : "Archivo de la agenda"}</span>
        <time dateTime={event.startsOn}><strong>{Number(event.startsOn.slice(-2))}</strong>{dateFormat.format(new Date(event.startsOn)).replace(/^\d+ de /, "")}</time>
      </div>}
      <div className={styles.eventCopy}>
        <p className={styles.label}>Vívelo</p>
        <h2 id="vivelo-title">Cuando la ciudad <em>se cita.</em></h2>
        <p className={styles.body}>{nextEvent ? nextEvent.subtitle : "Consulta la agenda local para conocer las próximas citas y sus programas."}</p>
        {action(nextEvent?.href ?? "/eventos", nextEvent ? "Ver el evento" : "Consultar la agenda")}
      </div>
      <figure className={styles.car}>
        <div className={styles.eventPhoto}><Photo key={event?.image} src={event?.image} sizes="(max-width: 680px) 85vw, 42vw" fallback={CalendarDays} /></div>
        {event && <figcaption>{event.title}{!nextEvent && <small>{event.subtitle}</small>}</figcaption>}
      </figure>
    </section>

    <section id="mapa" className={styles.mapa} aria-labelledby="mapa-title">
      <div className={styles.mapCopy}>
        <p className={styles.label}>Mapa de bolsillo</p>
        <h2 id="mapa-title">Y ahora, <em>¿por dónde?</em></h2>
        <p className={styles.body}>Encuentra patrimonio, parques y servicios como fuentes o paradas de autobús.</p>
        {action("/mapa", "Abrir el mapa")}
      </div>
      <div className={styles.carto}>
        {mapboxAccessToken && pins.length > 0 && <HomePocketMap accessToken={mapboxAccessToken} cityName={cityName} items={pins} onOpen={onNavigate} hideOpen />}
        {!mapboxAccessToken && visiblePins.length > 0 && <div className={styles.pinPreview} aria-hidden="true">
          {visiblePins.map((spot, index) => <span key={spot.id} style={{
            left: `${18 + (spot.longitude - west) / span * 64}%`,
            top: `${18 + (north - spot.latitude) / span * 64}%`,
          }}>{index + 1}</span>)}
        </div>}
        <div className={styles.mapLegend}>
          <p>En el mapa de {cityName}</p>
          {pins.length > 0 ? <ul>
            {visiblePins.map((spot, index) => <li key={spot.id}>
              {mapboxAccessToken ? <MapPin size={18} aria-hidden="true" /> : <b aria-hidden="true">{index + 1}</b>}<span>{spot.title}<small>{spot.category}</small></span>
            </li>)}
          </ul> : <p className={styles.mapEmpty}>Monumentos, zonas verdes y servicios locales.</p>}
        </div>
      </div>
    </section>
  </div>;
}
