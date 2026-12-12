"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, Check, ChevronDown, MapPin, Moon, Sun, X } from "lucide-react";

import { readSelectedCity, saveSelectedCity, type StoredCity } from "@/features/location/city-preference";
import { ZylenPickFooter } from "@/components/layout/zylenpick-footer";
import patterns from "@/components/design-system/patterns.module.css";
import { homeHref, initialHomeSelection, type HomeResult } from "./home-discovery-model";
import { HomeEcosystem, type HomeMapSpot } from "./home-ecosystem";
import { HomeOrbit } from "./home-orbit";
import styles from "./home-discovery.module.css";

const returnKey = "pickyalo.home.return";

export type PickyaloHomeProps = {
  cities: StoredCity[];
  citySlug: string;
  cityName: string;
  items: HomeResult[];
  today: string;
  mapboxAccessToken: string;
  mapSpots?: HomeMapSpot[];
  streetImage?: string;
  archive?: HomeResult;
  entryImages: {
    commerce: string;
    discover: string;
    events: string;
  };
};

export function PickyaloHome({ cities, citySlug, cityName, items, today, mapboxAccessToken, entryImages, mapSpots, streetImage, archive }: PickyaloHomeProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [cityOpen, setCityOpen] = useState(false);
  const [orbitScene, setOrbitScene] = useState<"commerce" | "discover" | "events">("commerce");
  const { resolvedTheme, setTheme } = useTheme();
  const [themeReady, setThemeReady] = useState(false);
  const cityDialog = useRef<HTMLDialogElement>(null);
  const cityButton = useRef<HTMLButtonElement>(null);
  const shortCityName = cityName === "Talavera de la Reina" ? "Talavera" : cityName;

  useEffect(() => setThemeReady(true), []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("ciudad")) return;
    try {
      const stored = readSelectedCity();
      if (stored && stored.slug !== citySlug && cities.some((city) => city.slug === stored.slug)) {
        router.replace(homeHref(stored.slug, initialHomeSelection), { scroll: false });
      }
    } catch { /* The Home remains usable when browser storage is disabled. */ }
  }, [cities, citySlug, router]);

  useEffect(() => {
    if (cityOpen) cityDialog.current?.showModal();
    else if (cityDialog.current?.open) cityDialog.current.close();
  }, [cityOpen]);

  const remember = useCallback(() => {
    try { sessionStorage.setItem(returnKey, homeHref(citySlug, initialHomeSelection)); } catch {}
  }, [citySlug]);

  function selectCity(city: StoredCity) {
    setCityOpen(false);
    try { saveSelectedCity(city); } catch {}
    startTransition(() => router.push(homeHref(city.slug, initialHomeSelection), { scroll: false }));
  }

  return <div className={styles.home} data-home-path="inicio" data-orbit-scene={orbitScene}>
    <a href="#home-content" className={patterns.skipLink}>Saltar al contenido</a>
    <div className={patterns.container}>
      <header className={styles.header}>
        <Link href="/" aria-label="Pickyalo · inicio" className={styles.brand}>
          <Image className={styles.logoLight} src="/logo/LogoNuevo.svg" alt="Pickyalo" width={124} height={44} priority />
          <Image className={styles.logoDark} src="/logo/LogoNuevo_Negativo.svg" alt="Pickyalo" width={124} height={44} />
        </Link>
        <div className={styles.headerActions}>
        <button ref={cityButton} className={styles.locality} onClick={() => setCityOpen(true)} aria-haspopup="dialog" disabled={pending}>
          <MapPin size={16} aria-hidden="true" /><span>{shortCityName}</span><ChevronDown size={14} aria-hidden="true" />
        </button>
        <button className={patterns.iconButton} type="button" aria-label="Modo granate" aria-pressed={themeReady && resolvedTheme === "dark"} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Moon className={styles.logoLight} size={19} aria-hidden="true" /><Sun className={styles.logoDark} size={19} aria-hidden="true" />
        </button>
        </div>
      </header>

    </div>

      <main id="home-content" tabIndex={-1}>
        <HomeOrbit images={entryImages} cityName={shortCityName} onNavigate={remember} onSceneChange={setOrbitScene} />

        <HomeEcosystem items={items} cityName={shortCityName} today={today} mapSpots={mapSpots}
          streetImage={streetImage} archive={archive} mapboxAccessToken={mapboxAccessToken} onNavigate={remember} />
      </main>

    <ZylenPickFooter theme="auto" compact />

    <dialog ref={cityDialog} className={patterns.dialog} aria-labelledby="city-heading" onCancel={() => setCityOpen(false)} onClose={() => { setCityOpen(false); cityButton.current?.focus(); }} onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setCityOpen(false);
    }}>
      <div className={styles.cityPanel}>
        <div className={styles.cityTitle}>
          <h2 id="city-heading">Elige tu localidad</h2>
          <button className={patterns.iconButton} onClick={() => setCityOpen(false)} aria-label="Cerrar selección de localidad"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className={styles.cityList}>{cities.map((city) => <button key={city.slug} onClick={() => selectCity(city)} aria-pressed={city.slug === citySlug}><MapPin size={18} aria-hidden="true" /><span>{city.name}</span>{city.slug === citySlug ? <Check size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}</button>)}</div>
        {!cities.length && <p>No hemos podido cargar las localidades.</p>}
      </div>
    </dialog>
  </div>;
}
