"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { canTrackAnalytics } from "@/lib/analytics/analytics-privacy";
import { readAnalyticsConsent, subscribeAnalyticsConsent, writeAnalyticsConsent, type AnalyticsConsentStatus } from "@/lib/cookies/analytics-consent";
import { openCookiePreferences } from "./cookie-preferences-link";
import styles from "./cookie-consent.module.css";

export function CookieConsentBanner() {
  const pathname = usePathname();
  const [loaded, setLoaded] = useState(false);
  const [consent, setConsent] = useState<AnalyticsConsentStatus>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    setConsent(readAnalyticsConsent());
    setLoaded(true);
    function configure() {
      trigger.current = document.activeElement as HTMLElement;
      setOpen(true);
    }
    window.addEventListener(openCookiePreferences, configure);
    const stop = subscribeAnalyticsConsent(setConsent);
    return () => { window.removeEventListener(openCookiePreferences, configure); stop(); };
  }, []);

  function save(status: "accepted" | "rejected") {
    writeAnalyticsConsent(status);
    setConsent(status);
    setOpen(false);
  }

  return <>
    {loaded && consent === null && canTrackAnalytics({pathname, search: ""}) && <section className={styles.banner} aria-label="Cookies de analítica">
      <div className={styles.row}>
        <p><strong>Cookies de analítica</strong><br/>Con tu permiso, medimos el uso de Pickyalo para mejorarlo.</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => save("accepted")}>Aceptar</button>
          <button type="button" onClick={() => save("rejected")}>Rechazar</button>
          <button type="button" onClick={event => { trigger.current = event.currentTarget; setOpen(true); }}>Configurar</button>
        </div>
      </div>
    </section>}
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay}/>
        <Dialog.Content className={styles.panel} onCloseAutoFocus={event => {
          if (trigger.current?.isConnected) { event.preventDefault(); trigger.current.focus(); }
        }}>
          <div className={styles.header}>
            <Dialog.Title>Preferencias de cookies</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Cerrar preferencias"><X size={20}/></Dialog.Close>
          </div>
          <Dialog.Description>Las cookies esenciales permiten usar Pickyalo. La analítica con PostHog y Google Analytics es opcional.</Dialog.Description>
          <p>Analítica {consent === "accepted" ? "activa" : "desactivada"}</p>
          <div className={styles.actions}>
            <button type="button" onClick={() => save("accepted")}>Aceptar</button>
            <button type="button" onClick={() => save("rejected")}>Rechazar</button>
          </div>
          <Link href="/cookies" onClick={() => setOpen(false)}>Política de cookies</Link>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
