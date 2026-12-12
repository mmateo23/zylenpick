"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LoaderCircle, Pause, Play, RotateCcw } from "lucide-react";
import styles from "./urban-exhibit.module.css";

function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

type Props = { src: string; transcript: string };

export function ExhibitNarration({ src, transcript }: Props) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = ref.current;
    return () => audio?.pause();
  }, []);
  const [status, setStatus] = useState<"paused" | "loading" | "playing" | "error">("paused");
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const playing = status === "playing";
  const pending = status === "loading";
  const failed = status === "error";
  const label = failed ? "Reintentar audio" : playing ? "Pausar narración" :
    pending ? "Cancelar carga" : elapsed > 0 && elapsed < duration ? "Seguir escuchando" : "Escucha su historia";

  async function toggle() {
    const audio = ref.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (failed) audio.load();
    setStatus("loading");
    try {
      await audio.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setStatus("error");
    }
  }

  return <div className={styles.narration} data-playing={playing}>
    <audio ref={ref} src={src} preload="metadata"
      onDurationChange={({ currentTarget }) => setDuration(Number.isFinite(currentTarget.duration) ? currentTarget.duration : 0)}
      onTimeUpdate={({ currentTarget }) => setElapsed(currentTarget.currentTime)}
      onPlaying={() => setStatus("playing")}
      onWaiting={({ currentTarget }) => { if (!currentTarget.paused) setStatus("loading"); }}
      onPause={({ currentTarget }) => { if (!currentTarget.error) setStatus("paused"); }}
      onEnded={() => setStatus("paused")}
      onError={() => setStatus("error")}
    />
    <div className={styles.transport}>
      <button className={styles.play} type="button" onClick={toggle}>
        <span className={styles.disc} aria-hidden="true">
          {failed ? <RotateCcw/> : pending ? <LoaderCircle className={styles.loader}/> :
            playing ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
        </span>
        <span>{label}</span>
      </button>
      <span className={styles.time}>
        {elapsed > 0 && `${time(elapsed)} / `}{duration > 0 && time(duration)}
      </span>
      <input type="range" min={0} max={duration} value={elapsed} step="0.1"
        aria-label="Progreso de la narración" aria-valuetext={`${time(elapsed)} de ${time(duration)}`}
        disabled={!duration || failed} className={styles.seek}
        style={{backgroundSize:`${duration ? Math.min(100, 100 * elapsed / duration) : 0}% 3px, 100% 3px`}}
        onChange={event => {
          if (!ref.current) return;
          ref.current.currentTime = event.currentTarget.valueAsNumber;
          setElapsed(ref.current.currentTime);
        }}/>
    </div>
    <div role="status">{failed ? "Audio no disponible." : pending ? "Cargando narración…" : ""}</div>
    {transcript && <details className={styles.transcript}>
      <summary>Transcripción <ChevronDown/></summary>
      <p>{transcript}</p>
    </details>}
  </div>;
}
