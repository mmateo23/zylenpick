"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Expand, MapPin, Navigation, Share2 } from "lucide-react";
import { PlacePhotoViewer } from "./place-photo-viewer";
import { ExhibitNarration } from "./exhibit-narration";
import { readExhibit } from "@/app/mapa/read-exhibit";
import { ExploreStoryContent } from "@/components/explore/explore-story-content";
import { NativeDirectionsLink } from "@/components/maps/native-directions-link";
import { formatDistanceLabel, getDistanceInKm } from "@/features/location/browser-location";
import type { PublicMapPlace } from "@/features/map-places/types";
import styles from "./urban-exhibit.module.css";

type Story = Awaited<ReturnType<typeof readExhibit>>;
type Photo = { url: string; alt: string };
function photographs(place: PublicMapPlace, record: Story) {
  const photos: Photo[] = [];
  function add(url: string | null | undefined, alt: string) {
    if (url && /^(https?:\/\/|\/(?!\/))/.test(url) && !photos.some(photo => photo.url === url)) photos.push({url,alt});
  }
  add(place.coverImageUrl,place.name);
  for (const url of place.galleryImageUrls ?? []) add(url, place.name);
  add(record?.imageUrl,record?.imageAlt || place.name);
  for (const text of [record?.story,place.story]) {
    for (const match of Array.from((text || "").matchAll(/^!\[([^\]]*)\]\(([^\s)]+)\)\s*$/gm))) add(match[2],match[1] || place.name);
  }
  return photos;
}

export function UrbanExhibit({ place, places, category, night, distance, onClose, onRead, onWalk }: {
  place: PublicMapPlace; places: PublicMapPlace[]; category: string; night: boolean; distance:number|null;
  onClose: () => void; onRead: (place:PublicMapPlace) => void;
  onWalk?: (place: PublicMapPlace) => void;
}) {
  const [record,setRecord] = useState<Story>(null);
  const [loading,setLoading] = useState(Boolean(place.explore));
  const [photoIndex,setPhotoIndex] = useState(0);
  const [open, setOpen] = useState(true);
  const [missing, setMissing] = useState<string[]>([]);
  const [aspect, setAspect] = useState(4 / 3);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [zoom,setZoom] = useState(false);
  const [reading, setReading] = useState(false);
  const summaryScroll = useRef(0);
  const [feedback,setFeedback] = useState("");
  const opener = useRef<HTMLElement|null>(null);
  const explore = place.explore;
  useEffect(()=>{
    let active=true;
    if (explore) readExhibit(explore.routeSlug,explore.pointSlug,explore.publicToken)
      .then(value=>{if(active && value?.placeId===place.id)setRecord(value);})
      .catch(()=>{if(active)setFeedback("Puedes consultar la historia en su recorrido.");})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[explore,place.id]);
  const photos=photographs(place,record).filter(item => !missing.includes(item.url));
  const photo=photos[photoIndex] ?? photos[0];
  const story=record?.story || place.story;
  const intro=place.description || record?.introduction;
  const hasStory = Boolean(story && story.trim() !== intro?.trim());
  // Surface only explicit attributions as written by the editor.
  const attribution = story?.match(/(?:^|[.!?]\s+|\n)(La obra fue realizada por [^.!?\n]+[.!?])/i)?.[1];
  const related=places.filter(p=>p.id!==place.id && p.city.slug===place.city.slug && (p.category===place.category || p.category==="mural" || p.category==="monument" || p.explore))
    .map(p=>({p,km:getDistanceInKm(place.latitude,place.longitude,p.latitude,p.longitude)}))
    .filter(row=>row.km<=3).sort((a,b)=>a.km-b.km).slice(0,3);
  const exploreUrl=explore ? `/explora/${encodeURIComponent(explore.routeSlug)}/${encodeURIComponent(explore.pointSlug)}?unlock=${encodeURIComponent(explore.publicToken)}` : null;
  function stepPhoto(amount:number){setPhotoIndex(i=>(i+amount+photos.length)%photos.length);}
  async function share(){
    const url=new URL("/mapa",window.location.origin);
    url.searchParams.set("lugar",place.slug);
    try{
      if(navigator.share) await navigator.share({title:place.name,url:url.href});
      else {await navigator.clipboard.writeText(url.href);setFeedback("Enlace copiado.");}
    } catch(error){if((error as Error).name!=="AbortError")setFeedback("No se pudo compartir el lugar.");}
  }
  const pager=photos.length>1&&<div className={styles.pager}>
    <button aria-label="Fotografía anterior" onClick={()=>stepPhoto(-1)}><ChevronLeft/></button>
    <span aria-live="polite">{photoIndex+1} / {photos.length}</span>
    <button aria-label="Fotografía siguiente" onClick={()=>stepPhoto(1)}><ChevronRight/></button>
  </div>;
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay}/>
      <Dialog.Content className={styles.exhibit} data-night={night} data-photo={Boolean(photo)}
        data-shape={aspect < 0.95 ? "portrait" : aspect > 2 ? "panorama" : "landscape"}
        aria-describedby={undefined}
        onOpenAutoFocus={event => {
          opener.current = document.activeElement as HTMLElement;
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({preventScroll:true});
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (open) return;
          const target = opener.current?.isConnected ? opener.current :
            document.querySelector<HTMLElement>('[aria-label="Buscar y explorar lugares"]');
          target?.focus({preventScroll:true});
          onClose();
        }}>
        <header className={styles.bar}>
          <Dialog.Close aria-label="Volver al mapa"><ArrowLeft/> Mapa</Dialog.Close>
          <span>{reading ? place.name : <><MapPin/>{place.city.name}</>}</span>
          <button aria-label="Compartir lugar" onClick={share}><Share2/></button>
        </header>
        <div className={styles.content}>
        {photo && <figure className={styles.stage}>
          <div className={styles.art}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={photo.url} src={photo.url} alt={photo.alt} decoding="async"
              onLoad={({currentTarget: img})=>setAspect(img.naturalWidth / img.naturalHeight)}
              onError={() => {setMissing(urls => [...urls, photo.url]);setPhotoIndex(0);setZoom(false);}}/>
          </div>
          <div className={styles.photoControls}>
            {pager}
            <button type="button" className={styles.expand} onClick={()=>setZoom(true)} aria-label="Ampliar fotografía" ref={expandButton}><Expand/></button>
          </div>
        </figure>}
        <section className={styles.copy} aria-label="Sobre la obra" tabIndex={0}>
          <p className={styles.kind}>{category}</p>
          <Dialog.Title className={styles.title}>{place.name}</Dialog.Title>
          {loading && <p role="status" className={styles.loading}>Cargando historia…</p>}
          {feedback && <p role="status">{feedback}</p>}
          {record?.audioUrl && <ExhibitNarration key={record.audioUrl} src={record.audioUrl} transcript={record.transcript}/>}
          {intro && !reading && <div className={styles.prose}><ExploreStoryContent text={intro}/></div>}
          {hasStory && story && <>
            <button type="button" className={styles.read} aria-expanded={reading} aria-controls="exhibit-story"
              onClick={event=>{
                const trigger = event.currentTarget;
                const section = trigger.closest("section");
                const scroller = section && getComputedStyle(section).overflowY === "auto"
                  ? section : section?.parentElement;
                if (!reading) summaryScroll.current = scroller?.scrollTop ?? 0;
                setReading(value=>!value);
                requestAnimationFrame(()=>{
                  if (reading) scroller?.scrollTo(0, summaryScroll.current);
                  else trigger.scrollIntoView({block:"start"});
                });
              }}>
              <BookOpen/>{reading ? "Volver al resumen" : "Leer la historia"}<ChevronDown/>
            </button>
            <div className={styles.prose} id="exhibit-story" hidden={!reading}>
              {reading && <ExploreStoryContent text={story}/>}
            </div>
          </>}
          {attribution && !reading && !intro?.includes(attribution) && <p className={styles.credit}>{attribution}</p>}
          {related.length > 0 && <section className={styles.nearby}>
            <h3>Otras obras cerca</h3>
            {related.map(({p,km})=><button type="button" key={p.id} onClick={()=>onRead(p)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.coverImageUrl && <img alt="" src={p.coverImageUrl} loading="lazy" decoding="async" onError={e=>{e.currentTarget.hidden=true;}}/>}
              <span>{p.name}</span><small>{formatDistanceLabel(km)}</small><ChevronRight/>
            </button>)}
          </section>}
          <div className={styles.notes}>
            {place.openingHoursNote && <p>{place.openingHoursNote}</p>}
            {place.amenities.length>0 && <p>{place.amenities.join(" · ")}</p>}
            {(place.accessibilityNote || place.isAccessible) && <p>{place.accessibilityNote || "Acceso adaptado indicado"}</p>}
            {record?.credits && <p>{record.credits}</p>}
            {place.sourceUrl && <a className={styles.link} href={place.sourceUrl} target="_blank" rel="noreferrer">{place.sourceLabel||"Fuente"} <ArrowUpRight/></a>}
            {exploreUrl && <a className={styles.link} href={exploreUrl}>Abrir recorrido <ArrowUpRight/></a>}
          </div>
        </section>
        </div>
        <footer className={styles.foot}>
          {onWalk ? <button type="button" className={styles.directions} onClick={() => onWalk(place)}>
            <Navigation/> Cómo llegar <ArrowUpRight/>
          </button> : <NativeDirectionsLink className={styles.directions} destination={place} destinationLabel={place.name}>
            <Navigation/> Cómo llegar {distance!==null && <small>{formatDistanceLabel(distance)}</small>} <ArrowUpRight/>
          </NativeDirectionsLink>}
        </footer>
        {photo && <Dialog.Root open={zoom} onOpenChange={setZoom}>
          <PlacePhotoViewer src={photo.url} alt={photo.alt} title={place.name}
            returnFocus={() => expandButton.current?.focus({preventScroll:true})}
            onError={() => {setMissing(urls => [...urls, photo.url]);setPhotoIndex(0);setZoom(false);}}>
            {pager}
          </PlacePhotoViewer>
        </Dialog.Root>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
