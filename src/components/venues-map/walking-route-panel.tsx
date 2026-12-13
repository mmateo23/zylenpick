"use client";

import { useEffect, useRef } from "react";
import { Footprints, LocateFixed, MapPin, X } from "lucide-react";
import { NativeDirectionsLink } from "@/components/maps/native-directions-link";
import type { WalkingState } from "./use-walking-route";
import styles from "./urban-guide.module.css";

export function WalkingRoutePanel({ state, onLocate, onChooseOrigin, onRetry, onClose }: {
  state: WalkingState;
  onLocate: () => void;
  onChooseOrigin: () => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const destinationId = state.place.id;
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [destinationId]);

  const busy = state.status === "loading" || state.status === "locating";
  return <section className={styles.walking} aria-labelledby="walking-destination">
    <div className={styles.walkingHeader}>
      <div>
        <p><Footprints aria-hidden /> Ruta a pie</p>
        <h2 id="walking-destination" tabIndex={-1} ref={heading}>{state.place.name}</h2>
      </div>
      <button type="button" className={styles.tool} aria-label="Cerrar ruta a pie" onClick={onClose}><X aria-hidden /></button>
    </div>
    <p className={styles.walkingStatus} role="status">
      {state.status === "origin" && "Elige desde dónde quieres salir."}
      {state.status === "locating" && "Buscando tu ubicación…"}
      {state.status === "loading" && "Calculando el recorrido…"}
      {state.status === "error" && state.message}
      {state.status === "ready" && <>
        <strong>{state.route.duration < 60 ? "Menos de 1 min" : `${Math.ceil(state.route.duration / 60)} min`}</strong>
        {" · "}{state.route.distance < 1000 ? `${Math.round(state.route.distance)} m` : `${(state.route.distance / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} km`}
        {" · Tiempo estimado"}
      </>}
    </p>
    <div className={styles.walkingActions}>
      {(state.status === "origin" || (state.status === "error" && !state.origin)) &&
        <button type="button" onClick={onLocate}><LocateFixed aria-hidden /> Usar mi ubicación</button>}
      {state.status === "error" && state.origin &&
        <button type="button" onClick={onRetry}>Reintentar</button>}
      {!busy && <button type="button" onClick={onChooseOrigin}><MapPin aria-hidden />
        {state.origin ? "Cambiar salida" : "Marcar salida"}
      </button>}
      <NativeDirectionsLink destination={state.place} origin={state.origin} destinationLabel={state.place.name}>
        Abrir en mi app de mapas
      </NativeDirectionsLink>
    </div>
  </section>;
}
