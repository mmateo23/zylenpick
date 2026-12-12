"use client";

import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, CircleHelp, Copy, Monitor, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { updateScreen } from "@/features/screen/actions";
import {
  localScreenDateTime, MAX_SCREEN_ITEMS, parseLocalScreenDateTime, SCREEN_URL,
  type ScreenPanel,
} from "@/features/screen/model";
import styles from "./screen.module.css";
import { ScreenComposition } from "./screen-composition";

const sourceNames = { photo: "Foto del comercio", product: "Producto", promotion: "Promoción" };

export function ScreenManager({ venueId, panel }: { venueId: string; panel: ScreenPanel }) {
  const router = useRouter();
  const [settings, setSettings] = useState({
    playlist: panel.playlist, revision: panel.revision, startsAt: panel.startsAt, endsAt: panel.endsAt,
  });
  const [startInput, setStartInput] = useState<string>();
  const [endInput, setEndInput] = useState<string>();
  const [mounted, setMounted] = useState(false);
  const [selection, setSelection] = useState("");
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string; issuedFrom: ScreenPanel }>();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; message: string }>();
  const [expired, setExpired] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<{ code: string; copied: boolean }>();
  const codeOutput = useRef<HTMLOutputElement>(null);
  const currentCode = pairing &&
    (panel === pairing.issuedFrom || panel.pairingExpiresAt === pairing.expiresAt);
  const pendingCode = currentCode && !expired;

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!pairing) return;
    setExpired(false);
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(pairing.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pairing]);
  // Wait for the player to redeem the generated code. Refreshing only the Server
  // Component leaves the unsaved selection intact.
  useEffect(() => {
    if (!pendingCode) return;
    const timer = window.setInterval(() => router.refresh(), 4_000);
    return () => window.clearInterval(timer);
  }, [pendingCode, router]);

  const startsAt = startInput ?? (mounted ? localScreenDateTime(settings.startsAt) : "");
  const endsAt = endInput ?? (mounted ? localScreenDateTime(settings.endsAt) : "");
  const available = panel.sources.filter((source) => !settings.playlist.some((item) => item.sourceId === source.id));
  const byId = new Map(panel.sources.map((source) => [source.id, source]));

  async function perform(operation: "pair" | "save" | "active" | "disconnect", input?: unknown) {
    if (pending) return;
    setPending(true);
    setNotice(undefined);
    try {
      const result = await updateScreen(venueId, operation, input);
      if (!result.ok) {
        setNotice({ error: true, message: result.message });
        return;
      }

      if (operation === "pair" && result.code && result.expiresAt) {
        setPairing({ code: result.code, expiresAt: result.expiresAt, issuedFrom: panel });
        setExpired(false);
        setCopyFeedback(undefined);
      }
      if (operation === "save") setSettings((current) => ({ ...current, revision: result.revision ?? current.revision }));
      if (operation === "disconnect") {
        setPairing(undefined);
        setConfirmDisconnect(false);
      }
      const messages = {
        save: "Programación guardada.",
        active: input ? "Reproducción activada." : "Reproducción pausada.",
        disconnect: "Pantalla desvinculada.",
      };
      if (operation !== "pair") setNotice({ error: false, message: messages[operation] });
      router.refresh();
    } catch {
      setNotice({ error: true, message: "Comprueba la conexión e inténtalo de nuevo." });
    } finally {
      setPending(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      void perform("save", {
        ...settings,
        startsAt: startInput === undefined && settings.startsAt ? new Date(settings.startsAt).toISOString()
          : parseLocalScreenDateTime(startsAt),
        endsAt: endInput === undefined && settings.endsAt ? new Date(settings.endsAt).toISOString()
          : parseLocalScreenDateTime(endsAt),
      });
    } catch {
      setNotice({ error: true, message: "Revisa la fecha y hora de programación." });
    }
  }

  function move(index: number, offset: number) {
    const playlist = [...settings.playlist];
    const next = index + offset;
    if (next < 0 || next >= playlist.length) return;
    [playlist[index], playlist[next]] = [playlist[next], playlist[index]];
    setSettings({ ...settings, playlist });
  }

  const pairingCode = pairing?.code.match(/.{4}/g)?.join("-");
  const currentFeedback = copyFeedback?.code === pairingCode ? copyFeedback : undefined;
  const lastSeen = mounted && panel.lastSeenAt ? new Date(panel.lastSeenAt).toLocaleString("es-ES") : null;
  const deviceStatus = panel.active ? "Activa" : panel.paired ? "En pausa" : "Por vincular";
  const preview = settings.playlist.map((item) => byId.get(item.sourceId)).find(Boolean);

  async function copyPairingCode() {
    if (!pendingCode || !pairing || !pairingCode || Date.parse(pairing.expiresAt) <= Date.now()) return;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(pairingCode);
        setCopyFeedback({ code: pairingCode, copied: true });
        return;
      } catch {
        // HTTP on the local network can block the Clipboard API.
      }
    }

    const selection = window.getSelection();
    const output = codeOutput.current;
    let copied = false;
    if (selection && output?.isConnected) {
      const range = document.createRange();
      range.selectNodeContents(output);
      selection.removeAllRanges();
      selection.addRange(range);
      try {
        copied = document.execCommand("copy");
      } catch {
        // Leave the code selected for a manual copy.
      }
      if (copied) selection.removeAllRanges();
    }
    setCopyFeedback({ code: pairingCode, copied });
  }

  return (
    <div className={styles.workspace}>
      {notice && <p className={styles.notice} role={notice.error ? "alert" : "status"}>{notice.message}</p>}

      <section className={`${styles.card} ${styles.deviceCard}`} aria-labelledby="device-title">
        <div className={styles.sectionTitle}>
          <div>
            <h2 id="device-title">Pantalla</h2>
            {lastSeen && <p>Última conexión {lastSeen}</p>}
          </div>
          <span className={styles.status} data-active={panel.active}>{deviceStatus}</span>
        </div>

        <figure className={styles.preview}>
          <div className={styles.previewFrame}>
            {preview ? (
              <ScreenComposition current={preview} sources={[preview]} preview />
            ) : (
              <span className={styles.previewEmpty}>
                <Monitor aria-hidden="true" size={40} strokeWidth={1.4} />
                Sin piezas en la lista
              </span>
            )}
          </div>
          <figcaption className={styles.previewLabel}>Vista previa de la lista</figcaption>
        </figure>

        {panel.paired ? (
          <div className={styles.deviceControls}>
            <button type="button" className={styles.primary} disabled={pending || (!panel.active && !panel.playlist.length)}
              onClick={() => void perform("active", !panel.active)}>
              {panel.active ? "Pausar reproducción" : "Activar reproducción"}
            </button>
            {!panel.active && !panel.playlist.length && <p>Guarda al menos una pieza para poder activar la pantalla.</p>}
            <button type="button" className={styles.secondary} disabled={pending}
              onClick={() => void perform("pair")}>Generar código de sustitución</button>
          </div>
        ) : (
          <button type="button" className={styles.primary} disabled={pending} onClick={() => void perform("pair")}>
            Generar código
          </button>
        )}

        {pendingCode && (
          <div className={styles.pairing}>
            <div className={styles.pairingHeader}>
              <h3>Código de vinculación</h3>
              <p>Válido durante 10 minutos</p>
            </div>
            <output ref={codeOutput} className={styles.displayCode}>{pairingCode}</output>
            <div className={styles.actions}>
              <button type="button" className={styles.secondary} onClick={() => void copyPairingCode()}>
                {currentFeedback?.copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
                {currentFeedback?.copied ? "Código copiado" : "Copiar código"}
              </button>
              <button type="button" className={styles.textButton} onClick={() => setPairing(undefined)}>Ocultar</button>
            </div>
            {currentFeedback && (
              <p role="status" className={currentFeedback.copied ? "sr-only" : undefined}>
                {currentFeedback.copied ? "Código copiado." : "Mantén pulsado el código para copiarlo manualmente."}
              </p>
            )}
            <p>En la TV, abre <strong>{mounted ? window.location.origin : ""}{SCREEN_URL}</strong> e introduce el código.</p>
            {panel.paired && <p>Si lo usas en otro equipo, sustituirá a la pantalla actual.</p>}
          </div>
        )}
        {expired && currentCode && <p>El código ha caducado. Genera uno nuevo si aún lo necesitas.</p>}
        {confirmDisconnect && (
          <div className={styles.pairing}>
            <p>La pantalla quedará en pausa y necesitará un código nuevo.</p>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={pending}
                onClick={() => void perform("disconnect")}>Confirmar desvinculación</button>
              <button type="button" className={styles.secondary} disabled={pending}
                onClick={() => setConfirmDisconnect(false)}>Cancelar</button>
            </div>
          </div>
        )}
        <div className={styles.deviceLinks}>
          <button type="button" className={styles.textButton} onClick={() => router.refresh()}>
            <RefreshCw size={15} aria-hidden="true" /> Actualizar conexión
          </button>
          <a href="/screen/check.html" className={styles.textButton}>
            <CircleHelp size={15} aria-hidden="true" /> Comprobar navegador
          </a>
          {panel.paired && (
            <button type="button" className={styles.textButton} disabled={pending}
              onClick={() => setConfirmDisconnect(true)}>Desvincular</button>
          )}
        </div>
      </section>

      <form className={`${styles.card} ${styles.programCard}`} onSubmit={save} aria-labelledby="program-title">
        <div className={styles.sectionTitle}>
          <h2 id="program-title">Programación</h2>
          <span className={styles.status}>{settings.playlist.length} {settings.playlist.length === 1 ? "pieza" : "piezas"}</span>
        </div>

        <div className={styles.addRow}>
          <label htmlFor="screen-source">Añadir del catálogo</label>
          <select id="screen-source" value={selection} onChange={(event) => setSelection(event.target.value)}>
            <option value="">Selecciona una pieza</option>
            {available.map((source) => (
              <option key={source.id} value={source.id}>
                {source.id === "photo:qr" ? "Foto del QR" : sourceNames[source.kind]} · {source.title}
              </option>
            ))}
          </select>
          <button type="button" className={styles.secondary}
            disabled={!available.some((source) => source.id === selection) || settings.playlist.length >= MAX_SCREEN_ITEMS}
            onClick={() => {
              setSettings({ ...settings, playlist: [...settings.playlist, { sourceId: selection, seconds: 8 }] });
              setSelection("");
            }}><Plus size={17} aria-hidden="true" /> Añadir</button>
        </div>
        {panel.sources.length === 0 && <p>El catálogo publicado aún no tiene imágenes disponibles para la pantalla.</p>}

        {settings.playlist.length > 0 && (
          <ol className={styles.playlist} aria-label="Orden de reproducción">
            {settings.playlist.map((item, index) => {
              const source = byId.get(item.sourceId);
              const title = source?.title ?? "Pieza no disponible";
              return (
                <li key={item.sourceId} className={styles.playlistItem}>
                  <span className={styles.pieceNumber} aria-hidden="true">{index + 1}</span>
                  <span className={styles.piece}>
                    <strong>{title}</strong>
                    <span>{source ? sourceNames[source.kind] : "Retírala para guardar los cambios."}</span>
                  </span>
                  <label className={styles.seconds}>
                    Segundos
                    <input type="number" min={3} max={120} required value={item.seconds || ""}
                      aria-label={`Duración de ${title}`}
                      onChange={(event) => {
                        const seconds = Number(event.target.value);
                        setSettings({ ...settings, playlist: settings.playlist.map((entry) =>
                          entry.sourceId === item.sourceId ? { ...entry, seconds } : entry) });
                      }} />
                  </label>
                  <div className={styles.itemActions}>
                    <button type="button" className={styles.secondary} disabled={index === 0}
                      aria-label={`Subir ${title}`} onClick={() => move(index, -1)}><ArrowUp size={17} aria-hidden="true" /></button>
                    <button type="button" className={styles.secondary} disabled={index === settings.playlist.length - 1}
                      aria-label={`Bajar ${title}`} onClick={() => move(index, 1)}><ArrowDown size={17} aria-hidden="true" /></button>
                    <button type="button" className={styles.secondary} aria-label={`Quitar ${title}`}
                      onClick={() => setSettings({ ...settings,
                        playlist: settings.playlist.filter((entry) => entry.sourceId !== item.sourceId) })}><Trash2 size={17} aria-hidden="true" /></button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {settings.playlist.some((item) => byId.get(item.sourceId)?.kind === "promotion") &&
          <p>Añade solo promociones autorizadas para tu establecimiento. Se respetan sus fechas de vigencia.</p>}
        <fieldset className={styles.schedule}>
          <legend>Horario de reproducción</legend>
          <div className={styles.dates}>
            <label>Desde <input type="datetime-local" value={startsAt} onChange={(event) => setStartInput(event.target.value)} /></label>
            <label>Hasta <input type="datetime-local" value={endsAt} onChange={(event) => setEndInput(event.target.value)} /></label>
          </div>
          <p>Horas de este dispositivo. Sin fechas, la pantalla puede reproducir a cualquier hora.</p>
        </fieldset>
        <div className={styles.formFooter}>
          <button type="submit" className={styles.primary} disabled={pending || !mounted}>Guardar programación</button>
        </div>
      </form>
    </div>
  );
}
