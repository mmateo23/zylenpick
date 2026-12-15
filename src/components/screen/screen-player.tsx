"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  SCREEN_DEVICE_API, SCREEN_LEASE_MS, SCREEN_POLL_MS, SCREEN_URL,
  visibleScreenSlides, type ScreenManifest,
} from "@/features/screen/model";
import styles from "./screen.module.css";
import { parseScreenAppearance } from "@/features/screen/appearance";
import { ScreenWaiting } from "./screen-waiting";
import { ScreenComposition } from "./screen-composition";

type DeviceState =
  | { state: "ready"; manifest: ScreenManifest; checkedAt: number }
  | { state: "checking" | "unpaired" | "locked" | "unavailable" };

export function ScreenPlayer() {
  const [device, setDevice] = useState<DeviceState>({ state: "checking" });
  const [pollSession, restartPolling] = useState(0);
  const [clock, setClock] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 1250);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  useEffect(() => {
    let active = true;
    let nextPoll = 0;
    let controller: AbortController | undefined;

    async function poll() {
      const checkedAt = performance.now();
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 7_000);
      try {
        const response = await fetch(SCREEN_DEVICE_API, { cache: "no-store", signal: controller.signal });
        if (!active) return;
        if (response.status === 401) {
          setDevice({ state: "locked" });
        } else if (response.ok) {
          const result = await response.json();
          if (!active) return;
          setClock(performance.now());
          setDevice(result.state === "ready"
            ? { state: "ready", manifest: result.manifest, checkedAt }
            : { state: "unpaired" });
        } else {
          setDevice((previous) => previous.state === "ready" ? previous : { state: "unavailable" });
        }
      } catch {
        if (active) setDevice((previous) => previous.state === "ready" ? previous : { state: "unavailable" });
      } finally {
        window.clearTimeout(timeout);
        if (active) nextPoll = window.setTimeout(poll, SCREEN_POLL_MS);
      }
    }

    void poll();
    const tick = window.setInterval(() => setClock(performance.now()), 500);
    const retry = window.setInterval(() => setFailedImages(previous => previous.length ? [] : previous), 60_000);
    const recover = () => {
      if (document.visibilityState === "hidden") return;
      setClock(performance.now());
      setFailedImages([]);
      restartPolling((current) => current + 1);
    };
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(nextPoll);
      window.clearInterval(tick);
      window.clearInterval(retry);
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
    };
  }, [pollSession]);

  const leaseExpired = device.state === "ready" && clock - device.checkedAt >= SCREEN_LEASE_MS;
  const slides = device.state === "ready" && !leaseExpired
    ? visibleScreenSlides(device.manifest, Date.parse(device.manifest.serverTime) + Math.max(0, clock - device.checkedAt))
      .filter((slide) => !failedImages.includes(slide.imageUrl))
    : [];
  const slide = slides.find((item) => item.id === selectedId) ?? slides[0];
  const sequence = slides.map((item) => item.id).join(",");
  const slideId = slide?.id;
  const duration = slide?.seconds;
  const preload = slides.length > 1 ? slides[(slides.indexOf(slide) + 1) % slides.length].imageUrl : null;

  useEffect(() => {
    if (!preload) return;
    const image = new Image();
    image.decoding = "async";
    image.src = preload;
  }, [preload]);

  useEffect(() => {
    if (!slideId || !duration || !sequence.includes(",")) return;
    const ids = sequence.split(",");
    const next = ids[(ids.indexOf(slideId) + 1) % ids.length];
    const timer = window.setTimeout(() => setSelectedId(next), duration * 1_000);
    return () => window.clearTimeout(timer);
  }, [slideId, duration, sequence]);

  async function pair(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(SCREEN_DEVICE_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(response.status === 401 ? "Vuelve a entrar con la contraseña del piloto."
          : typeof result.error === "string" ? result.error : "No se ha podido vincular la pantalla.");
        return;
      }
      setCode("");
      setConfirming(true);
      setDevice({ state: "checking" });
      restartPolling((current) => current + 1);
    } catch {
      setError("Comprueba la conexión e inténtalo de nuevo.");
    } finally {
      setSubmitting(false);
    }
  }

  const appearance = device.state === "ready" && !leaseExpired ? parseScreenAppearance(device.manifest.appearance) : null;

  if (slide && !confirming) {
    return (
      <main className={styles.player}>
        <div className={styles.playbackFrame} data-reveal data-orientation={appearance?.orientation}>
        <ScreenComposition current={slide} sources={slides} palette={appearance?.palette} brandColor={appearance?.brandColor}
          onFailure={url => setFailedImages(previous => previous.includes(url) ? previous : [...previous, url])} />
        </div>
        <button type="button" className={styles.fullscreen} onClick={() => {
          void document.documentElement.requestFullscreen?.().catch(() => undefined);
        }}>Pantalla completa</button>
      </main>
    );
  }

  const message = leaseExpired || device.state === "unavailable" ? "Esperando conexión"
    : device.state === "locked" ? "El acceso al piloto ha caducado"
    : device.state === "ready" && device.manifest.state === "scheduled" ? "Fuera del horario programado"
    : device.state === "ready" && device.manifest.state === "paused" ? "Reproducción pausada"
    : device.state === "ready" ? "Esperando contenido"
    : "Conectando";

  const linked = device.state === "ready" && !leaseExpired;
  return <main className={styles.player}>
    <ScreenWaiting variant={appearance?.waitingStyle} images={device.state === "ready" && !leaseExpired ? device.manifest.waitingImages : undefined}
      linked={linked} title={device.state === "unpaired" || device.state === "locked" ? undefined : linked ? "Pantalla vinculada" : "Pickya Screen"} status={confirming && linked ? "Conexión confirmada" : device.state === "unpaired" ? "Lista para vincular" : message}>
        {device.state === "unpaired" ? (
          <form onSubmit={pair} className={styles.form}>
            <h1>Vincula tu pantalla</h1>
            <p>En Pickyalo Business, abre Pickya Screen y genera un código. Introdúcelo aquí. Caduca a los 10 minutos.</p>
            <input id="screen-code" className={styles.codeInput} autoComplete="off" autoCapitalize="characters"
              aria-label="Código de vinculación de 12 caracteres" placeholder="••••  ••••  ••••" spellCheck={false}
              maxLength={32} value={code} onChange={(event) => {
                const clean = event.target.value.toUpperCase().replace(/[\s-]/g, "").slice(0,12);
                setCode(clean.match(/.{1,4}/g)?.join(" ") ?? "");
                setError("");
              }} required />
            <button type="submit" disabled={submitting || code.replaceAll(" ", "").length !== 12}>
              {submitting ? "Vinculando…" : "Vincular pantalla"}
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        ) : null}
        {device.state === "locked" && <a className={styles.secondary} href={SCREEN_URL}>Volver a entrar</a>}
    </ScreenWaiting>
  </main>;
}
