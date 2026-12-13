"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { MoveHorizontal, X, ZoomIn, ZoomOut } from "lucide-react";
import styles from "./urban-exhibit.module.css";

export function PlacePhotoViewer({ src, alt, title, children, returnFocus, onError }: {
  src: string;
  alt: string;
  title: string;
  children?: ReactNode;
  returnFocus?: () => void;
  onError?: () => void;
}) {
  const pan = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState<{ src: string; ratio: number }>();
  const [enlargedSrc, setEnlargedSrc] = useState<string>();
  const aspect = dimensions?.src === src ? dimensions.ratio : null;
  const panorama = aspect !== null && aspect > 2;
  const enlarged = enlargedSrc === src;
  useEffect(() => {
    const frame = pan.current;
    if (!frame) return;
    frame.scrollTo(enlarged && !panorama ? (frame.scrollWidth - frame.clientWidth) / 2 : 0,
      enlarged ? (frame.scrollHeight - frame.clientHeight) / 2 : 0);
    if (enlarged) frame.focus({ preventScroll: true });
  }, [enlarged, aspect, panorama, src]);

  const zoom = enlarged && aspect
    ? panorama
      ? {
          width: `min(6400px, max(165cqw, min(${65 * aspect}cqh, ${26 * aspect}rem)))`,
          height: `min(${6400 / aspect}px, max(${165 / aspect}cqw, min(65cqh, 26rem)))`,
        }
      : { width: `min(200cqw, ${200 * aspect}cqh)`, height: `min(200cqh, ${200 / aspect}cqw)` }
    : undefined;

  return (<Dialog.Portal>
            <Dialog.Content className={styles.viewer} aria-describedby={undefined}
              onCloseAutoFocus={event => {
                setEnlargedSrc(undefined);
                if (returnFocus) { event.preventDefault(); returnFocus(); }
              }}>
              <Dialog.Title className="sr-only">{alt}</Dialog.Title>
              <div className={styles.viewerBar}>
                <span>{title}</span>
                <button type="button" disabled={!aspect} className={panorama ? styles.panoramaToggle : undefined}
                  aria-label={enlarged ? "Ver foto completa" : panorama ? "Recorrer panorámica" : "Ver detalle al doble"}
                  onClick={() => setEnlargedSrc(enlarged ? undefined : src)}>
                  {enlarged ? <ZoomOut/> : panorama ? <MoveHorizontal/> : <ZoomIn/>}
                  {panorama && <span aria-hidden="true">{enlarged ? "Foto completa" : "Recorrer foto"}</span>}
                </button>
                <Dialog.Close aria-label="Cerrar fotografía"><X/></Dialog.Close>
              </div>
              <div ref={pan} className={styles.pan} tabIndex={0} role="region" aria-label="Fotografía ampliada" data-enlarged={enlarged}
                data-panorama={panorama}
                onPointerDown={event=>{
                  if (enlarged && event.pointerType==="mouse" && event.button===0) event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={event=>{
                  if (event.currentTarget.hasPointerCapture(event.pointerId) && event.pointerType==="mouse") {
                    event.currentTarget.scrollBy(-event.movementX, -event.movementY);
                  }
                }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={src} src={src} alt={alt} draggable={false}
                  onLoad={({ currentTarget: image }) => {
                    if (image.naturalHeight) setDimensions({ src, ratio: image.naturalWidth / image.naturalHeight });
                  }}
                  onError={onError} style={zoom}/>
              </div>
              {(children || (panorama && enlarged)) && <div className={styles.viewerFooter}>
                {panorama && enlarged && <p role="status">Desliza o arrastra hacia los lados para recorrer la foto.</p>}
                {children}
              </div>}
            </Dialog.Content>
          </Dialog.Portal>);
}
