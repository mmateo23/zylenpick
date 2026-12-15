"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { Maximize, Monitor, Smartphone, X } from "lucide-react";
import { ScreenComposition } from "./screen-composition";
import { screenLayout, type ScreenPiece } from "@/features/screen/model";
import styles from "./screen-studio.module.css";

import { parseScreenAppearance, screenPalettes, waitingStyles, type ScreenAppearance } from "@/features/screen/appearance";
import { ScreenWaiting } from "./screen-waiting";

const compositions = { hero: "Hero", menu: "Editorial Menu", showcase: "Showcase", photo: "Foto", promotion: "Promoción" };

export function ScreenStylePreview({ current, sources, onPiece, brandColor, appearance, onChange, onPublish, pending, supported }: {
  appearance: ScreenAppearance;
  onChange: (value: ScreenAppearance) => void;
  onPublish: () => void;
  pending: boolean;
  supported: boolean;
  current?: ScreenPiece;
  brandColor?: string;
  sources: ScreenPiece[];
  onPiece: (id: string) => void;
}) {
  function change(patch: Partial<ScreenAppearance>) {
    const next = parseScreenAppearance({ ...appearance, ...patch });
    if (next) onChange(next);
  }
  const { palette, orientation, waitingStyle } = appearance;
  const portrait = orientation === "portrait";
  const displayedPalette = palette === "brand" && !(appearance.brandColor || brandColor) ? "cream" : palette;
  const options = brandColor ? [...screenPalettes, {id: "brand" as const, label: "Color del comercio"}] : screenPalettes;
  const waitingImages = Array.from(new Set(sources.filter(piece => piece.kind !== "promotion").map(piece => piece.imageUrl))).slice(0, 3);

  const [canvas, setCanvas] = useState<"content" | "waiting">("content");
  const presentation = canvas === "waiting"
    ? <ScreenWaiting preview variant={waitingStyle} images={waitingImages} status="Pantalla vinculada"/>
    : current ? <ScreenComposition current={current} sources={sources} palette={displayedPalette}
        brandColor={appearance.brandColor ?? brandColor} preview/>
      : <p className={styles.empty}>Añade una pieza en Contenido para previsualizarla aquí.</p>;

  return (
    <section className={styles.studio} aria-label="Estudio de apariencia">
      <div className={styles.stage}>
        <header className={styles.toolbar}>
          <div className={styles.segment} role="group" aria-label="Escena de vista previa">
            <button type="button" aria-pressed={canvas === "content"} onClick={() => setCanvas("content")}>Emisión</button>
            <button type="button" aria-pressed={canvas === "waiting"} onClick={() => setCanvas("waiting")}>Espera</button>
          </div>
          <Dialog.Root>
            <Dialog.Trigger className={styles.expand} disabled={canvas === "content" && !current}>
              <Maximize size={17} aria-hidden="true"/><span>Pantalla completa</span>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className={styles.overlay}/>
              <Dialog.Content className={styles.theatre} aria-describedby={undefined}>
                <Dialog.Title className="sr-only">Vista previa a pantalla completa</Dialog.Title>
                <Dialog.Close className={styles.exit} aria-label="Salir de pantalla completa"><X size={23}/></Dialog.Close>
                <div className={styles.canvas} data-portrait={portrait}>{presentation}</div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </header>
        <div className={styles.canvas} data-portrait={portrait}>{presentation}</div>
      </div>

      <aside className={styles.inspector} aria-label="Configuración visual">
        <fieldset>
          <legend>Formato</legend>
          <div className={styles.segment}>
            <button type="button" aria-pressed={!portrait} onClick={() => change({ orientation: "landscape" })}>
              <Monitor size={16} aria-hidden="true"/> Horizontal
            </button>
            <button type="button" aria-pressed={portrait} onClick={() => change({ orientation: "portrait" })}>
              <Smartphone size={16} aria-hidden="true"/> Vertical
            </button>
          </div>
        </fieldset>
        {current && sources.length > 1 && <label className={styles.field}>Pieza de muestra
          <select value={current.id} onChange={event => { onPiece(event.currentTarget.value); setCanvas("content"); }}>
            {sources.map(piece => <option key={piece.id} value={piece.id}>
              {compositions[screenLayout(sources, piece).layout]} · {piece.title}
            </option>)}
          </select>
        </label>}
        <fieldset className={styles.palettes}>
          <legend>Paleta de emisión</legend>
          {options.map(option => <label key={option.id} className={styles.option} data-active={displayedPalette === option.id}>
            <input type="radio" name="screen-style" value={option.id} checked={displayedPalette === option.id}
              onChange={() => { change({ palette: option.id, brandColor: option.id === "brand" ? brandColor : undefined }); setCanvas("content"); }}/>
            <span className={styles.swatch} data-palette={option.id}
              style={option.id === "brand" ? {background: brandColor} : undefined} aria-hidden="true"/>
            <span>{option.label}</span>
          </label>)}
        </fieldset>
        <label className={styles.field}>Pantalla de espera
          <select value={waitingStyle} onChange={event => {
            const option = waitingStyles.find(item => item.id === event.currentTarget.value);
            if (option) { change({ waitingStyle: option.id }); setCanvas("waiting"); }
          }}>
            {waitingStyles.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        {supported ? <button type="button" className={styles.publish} onClick={onPublish} disabled={pending}>
          {pending ? "Publicando…" : "Publicar apariencia"}
        </button> : <p role="status">La publicación de apariencia requiere actualizar el servidor.</p>}
      </aside>
    </section>
  );
}
