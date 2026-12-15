"use client";

import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, CircleHelp, Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { updateScreen } from "@/features/screen/actions";
import {
  localScreenDateTime, MAX_SCREEN_ITEMS, parseLocalScreenDateTime, SCREEN_URL,
  type ScreenPanel,
} from "@/features/screen/model";
import styles from "./screen.module.css";
import { Tabs } from "radix-ui";
import { defaultAppearance, screenPairingUrl, type ScreenAppearance } from "@/features/screen/appearance";
import { ScreenStylePreview } from "./screen-style-preview";

const sourceNames = { photo: "Foto del comercio", product: "Producto", promotion: "Promoción" };

export function ScreenManager({ venueId, panel, gate, brandColor }: { venueId: string; panel: ScreenPanel; gate: boolean; brandColor?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState(panel.paired ? "content" : "devices");
  const [appearance, setAppearance] = useState<ScreenAppearance>(panel.appearance ?? defaultAppearance);
  const [now, setNow] = useState(0);
  const [settings, setSettings] = useState({
    playlist: panel.playlist, revision: panel.revision, startsAt: panel.startsAt, endsAt: panel.endsAt,
  });
  const [startInput, setStartInput] = useState<string>();
  const [endInput, setEndInput] = useState<string>();
  const [mounted, setMounted] = useState(false);
  const [previewId, setPreviewId] = useState("");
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

  useEffect(() => {
    setMounted(true);
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(clock);
  }, []);
  useEffect(() => {
    if (!pendingCode && (!panel.paired || tab !== "devices")) return;
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const timer = window.setInterval(refresh, pendingCode ? 4000 : 15000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [pendingCode, panel.paired, router, tab]);
  useEffect(() => {
    if (!pairing) return;
    setExpired(false);
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(pairing.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pairing]);
  const startsAt = startInput ?? (mounted ? localScreenDateTime(settings.startsAt) : "");
  const endsAt = endInput ?? (mounted ? localScreenDateTime(settings.endsAt) : "");
  const available = panel.sources.filter((source) => !settings.playlist.some((item) => item.sourceId === source.id));
  const byId = new Map(panel.sources.map((source) => [source.id, source]));

  async function perform(operation: "pair" | "save" | "active" | "disconnect" | "appearance", input?: unknown) {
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
      if (operation === "save" || operation === "appearance") setSettings((current) => ({ ...current, revision: result.revision ?? current.revision }));
      if (operation === "disconnect") {
        setPairing(undefined);
        setConfirmDisconnect(false);
      }
      const messages = {
        save: "Programación guardada.",
        appearance: "Apariencia publicada. La TV la recibirá al sincronizarse.",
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
  const freshSignal = Boolean(now && panel.lastSeenAt && now - Date.parse(panel.lastSeenAt) < 90_000);
  const deviceStatus = !panel.paired ? "Por vincular" : !now ? "Vinculada" :
    freshSignal ? "Señal reciente" : "Sin señal reciente";
  const linked = pairing && !currentCode && panel.paired && !panel.pairingExpiresAt;
  const previewSources = settings.playlist.flatMap(item => byId.get(item.sourceId) ?? []);
  const preview = previewSources.find(piece => piece.id === previewId) ?? previewSources[0];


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

  const pairingUrl = mounted ? screenPairingUrl(window.location.origin) : null;
  const loopback = mounted && /^(localhost|127(?:\\.\\d+){3}|\\[::1\\])$/.test(window.location.hostname);

  return (
    <Tabs.Root value={tab} onValueChange={setTab} className={styles.screenTabs} data-view={tab}>
      <Tabs.List className={styles.tabList} aria-label="Gestión de Screen">
        <Tabs.Trigger value="content">Contenido</Tabs.Trigger>
        <Tabs.Trigger value="appearance">Apariencia</Tabs.Trigger>
        <Tabs.Trigger value="devices">Dispositivos</Tabs.Trigger>
      </Tabs.List>
      {notice && <p className={styles.notice} role={notice.error ? "alert" : "status"}>{notice.message}</p>}

      <Tabs.Content value="devices" className={`${styles.card} ${styles.deviceCard}`} aria-labelledby="device-title">
        <div className={styles.sectionTitle}>
          <div>
            <h2 id="device-title">Televisión</h2>
            {panel.paired && <p>Reproducción {panel.active ? "activada" : "en pausa"}</p>}
            {lastSeen && <p>Última señal · {lastSeen}</p>}
          </div>
          <span className={styles.status} data-active={freshSignal}>{deviceStatus}</span>
        </div>

        {linked && <p role="status">Conexión confirmada. La televisión está vinculada.</p>}
        {!panel.paired && <p>En la TV, abre <a className={styles.pairUrl} href={pairingUrl ?? SCREEN_URL} target="_blank" rel="noreferrer">{pairingUrl ?? SCREEN_URL}</a>. {gate && "Entra con la clave del piloto. "}Introduce el código que generes aquí.</p>}
        {loopback && <p>Para vincular desde otro dispositivo, abre el panel con la dirección de este equipo en la red local.</p>}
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
              <p>Caduca a las {new Date(pairing!.expiresAt).toLocaleTimeString("es-ES")}</p>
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
      </Tabs.Content>

      <Tabs.Content value="appearance" className={styles.studioPanel}>
        <ScreenStylePreview current={preview} sources={previewSources} onPiece={setPreviewId}
          brandColor={brandColor} appearance={appearance} pending={pending}
          supported={panel.appearance !== undefined} onChange={setAppearance}
          onPublish={() => void perform("appearance", { appearance, revision: settings.revision })}/>
      </Tabs.Content>

      <Tabs.Content value="content">
      <form className={`${styles.card} ${styles.programCard}`} onSubmit={save} aria-labelledby="program-title">
        <div className={styles.sectionTitle}>
          <h2 id="program-title">Programación</h2>
          <span className={styles.status}>{settings.playlist.length} {settings.playlist.length === 1 ? "pieza" : "piezas"}</span>
        </div>

        <div className={styles.addRow}>
          <label htmlFor="screen-source">Añadir del catálogo</label>
          <select id="screen-source" value={selection} onChange={(event) => setSelection(event.target.value)}>
            <option value="">Selecciona una pieza</option>
            {(["product","photo","promotion"] as const).map(kind => {
              const group = available.filter(source => source.kind === kind);
              return group.length > 0 && <optgroup key={kind} label={sourceNames[kind]}>
                {group.map(source => <option key={source.id} value={source.id}>
                  {source.id === "photo:qr" ? "Foto del QR" : source.title}
                </option>)}
              </optgroup>;
            })}
          </select>
          <button type="button" className={styles.secondary}
            disabled={!available.some((source) => source.id === selection) || settings.playlist.length >= MAX_SCREEN_ITEMS}
            onClick={() => {
              setSettings({ ...settings, playlist: [...settings.playlist, { sourceId: selection, seconds: 8 }] });
              setPreviewId(selection);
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
      </Tabs.Content>
    </Tabs.Root>
  );
}
