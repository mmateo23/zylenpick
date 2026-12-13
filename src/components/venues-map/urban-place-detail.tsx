"use client";

import { useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowUpRight, Clock3, Expand, Navigation, X } from "lucide-react";
import { PlacePhotoViewer } from "./place-photo-viewer";
import { ExploreStoryContent } from "@/components/explore/explore-story-content";
import { CommercialPhoto } from "@/components/design-system/merchant-media";
import { NativeDirectionsLink } from "@/components/maps/native-directions-link";
import { MapPlaceIcon } from "@/features/map-places/icons";
import type { PublicMapPlace } from "@/features/map-places/types";
import { formatDistanceLabel } from "@/features/location/browser-location";
import styles from "./urban-place-detail.module.css";

export function UrbanPlaceDetail({ place, category, detail, distance, night, inside, onPlace, onClose, onWalk }: {
  place: PublicMapPlace;
  category: string;
  detail: "essential" | "discover";
  distance: number | null;
  night: boolean;
  inside: PublicMapPlace[];
  onPlace: (place: PublicMapPlace) => void;
  onClose: () => void;
  onWalk?: (place: PublicMapPlace) => void;
}) {
  const [missing, setMissing] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const essential = detail === "essential";
  return <Dialog.Root modal={!essential} open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      {!essential && <Dialog.Overlay className={styles.overlay}/>}
      <Dialog.Content className={styles.panel} data-detail={detail} data-night={night} aria-describedby={undefined}
        onOpenAutoFocus={event => {
          opener.current = document.activeElement as HTMLElement;
          if (essential && event.currentTarget instanceof HTMLElement) {
            event.preventDefault();
            event.currentTarget.focus({preventScroll:true});
          }
        }}
        onCloseAutoFocus={event => {
          if (opener.current?.isConnected) {
            event.preventDefault();
            opener.current.focus({preventScroll:true});
          } else {
            event.preventDefault();
            document.querySelector<HTMLElement>('[aria-label="Buscar y explorar lugares"]')?.focus({preventScroll:true});
          }
        }}>
        <header className={styles.heading}>
          {place.coverImageUrl && !missing ? <Dialog.Root>
            <Dialog.Trigger className={styles.thumbnail} aria-label={"Ampliar foto de " + place.name}>
              <CommercialPhoto src={place.coverImageUrl} priority onFailure={() => setMissing(true)}/>
              <Expand size={14} aria-hidden="true"/>
            </Dialog.Trigger>
            <PlacePhotoViewer src={place.coverImageUrl} title={place.name} alt={place.name} onError={() => setMissing(true)}/>
          </Dialog.Root> : <div className={styles.icon}><MapPlaceIcon name={place.iconName} aria-hidden="true"/></div>}
          <div>
            <p className={styles.label}>{category}{distance !== null && " · " + formatDistanceLabel(distance)}</p>
            <Dialog.Title>{place.name}</Dialog.Title>
          </div>
          <Dialog.Close className={styles.close} aria-label="Volver al mapa"><X size={21}/></Dialog.Close>
        </header>
        {(place.galleryImageUrls?.length ?? 0) > 0 && <div className={styles.photos} aria-label="Más fotos del lugar">
          {place.galleryImageUrls?.map((url, index) => <Dialog.Root key={url}>
            <Dialog.Trigger className={styles.thumbnail} aria-label={`Ampliar foto ${index + 2} de ${place.name}`}>
              <CommercialPhoto src={url}/>
              <Expand size={14} aria-hidden="true"/>
            </Dialog.Trigger>
            <PlacePhotoViewer src={url} title={place.name} alt={`Foto ${index + 2} de ${place.name}`}/>
          </Dialog.Root>)}
        </div>}
        {place.description && <div className={styles.prose}><ExploreStoryContent text={place.description}/></div>}
        {place.story && place.story.trim() !== place.description?.trim() && <details className={styles.story}>
          <summary>{detail === "discover" ? "Sobre este lugar" : "Más información"}</summary>
          <ExploreStoryContent text={place.story}/>
        </details>}
        {place.openingHoursNote && <p className={styles.hours}><Clock3 size={17} aria-hidden="true"/>{place.openingHoursNote}</p>}
        {place.amenities.length > 0 && <p>{place.amenities.join(" · ")}</p>}
        {(place.accessibilityNote || place.isAccessible) && <p>{place.accessibilityNote || "Acceso adaptado indicado"}</p>}
        {inside.length > 0 && <section className={styles.inside} aria-label="Puntos en este lugar">
          <h3>Dentro del lugar</h3>
          {inside.map((point, index) => {
            const duplicate = inside.some((other, position) => other.name === point.name && position !== index);
            const number = inside.slice(0, index + 1).filter(other => other.name === point.name).length;
            return <button type="button" key={point.id} onClick={() => onPlace(point)}>
            <span className={styles.insidePhoto}>
              <MapPlaceIcon name={point.iconName} aria-hidden="true"/>
              {point.coverImageUrl && <CommercialPhoto src={point.coverImageUrl}/>}
            </span>
            <span>{point.name}{duplicate && " · " + number}</span><ArrowUpRight size={16} aria-hidden="true"/>
          </button>;
          })}
        </section>}
        <footer className={styles.actions}>
          {onWalk ? <button type="button" className={styles.directions} onClick={() => onWalk(place)}>
            <Navigation size={17} aria-hidden="true"/> Cómo llegar
          </button> : <NativeDirectionsLink className={styles.directions} destination={place} destinationLabel={place.name}>
            <Navigation size={17} aria-hidden="true"/> Cómo llegar
          </NativeDirectionsLink>}
          {place.sourceUrl && <a className={styles.source} href={place.sourceUrl} target="_blank" rel="noreferrer">
            {place.sourceLabel || "Consultar fuente"} <ArrowUpRight size={16} aria-hidden="true"/>
          </a>}
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
