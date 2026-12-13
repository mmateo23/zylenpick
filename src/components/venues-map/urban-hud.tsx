import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, Compass, Headphones, Layers, LocateFixed, Maximize2, Minimize2, Moon, Navigation, Route, Search, SlidersHorizontal, Sun, X } from "lucide-react";
import { Popover } from "radix-ui";

import { getPlacePresentation } from "@/features/map-places/presentation";
import { MapPlaceIcon } from "@/features/map-places/icons";
import { getMapPlaceCategory, type MapPlaceCategoryDefinition } from "@/features/map-places/categories";
import { NativeDirectionsLink } from "@/components/maps/native-directions-link";
import type { PublicMapPlace } from "@/features/map-places/types";
import type { ExploreMapRoute } from "@/features/explore/map-routes";
import styles from "./urban-guide.module.css";
import type { UrbanDirection } from "./urban-directions";

type Props = {
  direction?: UrbanDirection;
  places: PublicMapPlace[]; city: string; categories: MapPlaceCategoryDefinition[]; hasStories:boolean;
  detailOpen?: boolean;
  routes?: ExploreMapRoute[];
  walkingPanel?: React.ReactNode;
  onWalk?: (place: PublicMapPlace) => void;
  filter:string; onFilter:(value:string)=>void; selected:PublicMapPlace|null; onPick:(place:PublicMapPlace)=>void;
  onClose:()=>void; onRead:()=>void; locate:()=>void; locating:boolean; satellite:boolean; onSatellite:()=>void;
  perspective:boolean; onPerspective:()=>void; night:boolean; onNight:()=>void; expanded:boolean; onExpand:()=>void; ready:boolean; message:string|null; routeActive:boolean;
};
const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export function UrbanHud(p:Props) {
  const [panel,setPanel]=useState<"search"|"filters"|"layers"|"routes"|null>(null);
  const [query,setQuery]=useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const openedPlace = useRef(false);
  useEffect(() => {
    if (p.selected) heading.current?.focus({preventScroll:true});
  }, [p.selected]);
  const found=p.places.filter(place=>fold(place.name+" "+getMapPlaceCategory(place.category,p.categories).label).includes(fold(query.trim())));
  const options=[{value:"all",label:"Todo",iconName:"MapPin"},{value:"nearby",label:"Cerca de mí",iconName:"PersonStanding"},...(p.hasStories?[{value:"explora",label:"Con historia",iconName:""}]:[]),...p.categories];
  const shortCity = p.city === "Talavera de la Reina" ? "Talavera" : p.city;
  const place=p.selected;
  const routes = p.routes ?? [];
  const [activeRoute, setActiveRoute] = useState<string | null>(null);
  const filterName = options.find(option=>option.value===p.filter)?.label;
  function closePlace() {
    p.onClose();
    searchTrigger.current?.focus({preventScroll:true});
  }
  function choose(v:string){p.onFilter(v);setPanel(null);}
  return <div className={styles.hud} data-night={p.night}>
    <h1 className="sr-only">Mapa de {p.city}</h1>
    <div className={styles.tools}>
      <Popover.Root open={panel==="search"} onOpenChange={v=>setPanel(v?"search":null)}>
        <Popover.Trigger ref={searchTrigger} className={styles.search} aria-label="Buscar y explorar lugares"><Search aria-hidden="true"/><span>Buscar<span className={styles.searchSuffix}> un lugar</span></span></Popover.Trigger>
        <Popover.Content className={styles.panel} align="start" sideOffset={7} collisionPadding={10} aria-label="Explorar lugares" onCloseAutoFocus={event=>{
            if(openedPlace.current){event.preventDefault();openedPlace.current=false;heading.current?.focus({preventScroll:true});}
          }}>
          <label className={styles.input}><Search/><input autoComplete="off" type="search" placeholder="Nombre o categoría" aria-label="Buscar por nombre o categoría" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <div className={styles.count} role="status">{found.length} {found.length===1?"lugar":"lugares"}</div><div className={styles.rows}>{found.map(item=><button key={item.id} onClick={()=>{openedPlace.current=true;p.onPick(item);setPanel(null);}}><MapPlaceIcon name={item.iconName}/><span>{item.name}</span><ArrowUpRight/></button>)}</div>
          {!found.length&&<button onClick={()=>{setQuery("");p.onFilter("all");}}>Ver todos los lugares</button>}
        </Popover.Content>
      </Popover.Root>
      {routes.length > 0 && <Popover.Root open={panel==="routes"} onOpenChange={v=>setPanel(v?"routes":null)}>
        <Popover.Trigger className={styles.tool} aria-label="Ver rutas a pie" title="Rutas a pie"><Route/></Popover.Trigger>
        <Popover.Content className={styles.panel} align="start" sideOffset={7} collisionPadding={10} aria-label="Rutas a pie" onCloseAutoFocus={event=>{
          if(openedPlace.current){event.preventDefault();openedPlace.current=false;heading.current?.focus({preventScroll:true});}
        }}>
          <h2>Rutas a pie</h2>
          {routes.map(route => <details key={route.slug} open={activeRoute === route.slug || (activeRoute === null && routes.length === 1) || undefined} className={styles.walk}>
            <summary><span><strong>{route.name}</strong><small>{route.stops.length} {route.stops.length === 1 ? "parada" : "paradas"}</small></span><ChevronDown aria-hidden /></summary>
            <ol>
              {route.stops.map(stop => <li key={stop.slug}>
                <button type="button" onClick={()=>{openedPlace.current=true;setActiveRoute(route.slug);p.onPick(stop.place);setPanel(null);}}>
                  <span className={styles.walkIndex}>{stop.position}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stop.imageUrl} alt="" width={48} height={38} loading="lazy" decoding="async" />
                  <span>{stop.title}</span><ArrowUpRight aria-hidden />
                </button>
              </li>)}
            </ol>
          </details>)}
        </Popover.Content>
      </Popover.Root>}
      <Popover.Root open={panel==="filters"} onOpenChange={v=>setPanel(v?"filters":null)}>
        <Popover.Trigger className={styles.tool} aria-label={p.direction ? "Leyenda y filtros por categoría" : "Categorías del mapa"} data-active={p.filter!=="all"} title="Categorías"><SlidersHorizontal/>{p.direction && <span className={styles.legendLabel}>Leyenda</span>}</Popover.Trigger>
        <Popover.Content className={styles.panel} sideOffset={7} collisionPadding={10} aria-label="Categorías del mapa"><h2>{p.direction ? "Leyenda y categorías" : "Categorías"}</h2><div className={styles.choices}>{options.map(o=><button key={o.value} aria-pressed={p.filter===o.value} onClick={()=>choose(o.value)}>{o.iconName?<MapPlaceIcon name={o.iconName}/>:<Headphones/>}{o.label}{p.filter===o.value&&<Check/>}</button>)}</div></Popover.Content>
      </Popover.Root>
      <button className={styles.tool} aria-label="Usar mi ubicación" title="Mi ubicación" disabled={p.locating} onClick={p.locate}><LocateFixed/></button>
      <Popover.Root open={panel==="layers"} onOpenChange={v=>setPanel(v?"layers":null)}>
        <Popover.Trigger className={styles.tool} aria-label="Estilo del mapa" title="Estilo del mapa"><Layers/></Popover.Trigger>
        <Popover.Content className={styles.panel} align="end" sideOffset={7} collisionPadding={10} aria-label="Cartografía"><h2>Cartografía</h2>
          <button aria-pressed={p.perspective} disabled={!p.ready} onClick={p.onPerspective}><Layers/>Perspectiva 3D {p.perspective&&<Check/>}</button>
          <button aria-pressed={p.satellite} onClick={p.onSatellite} disabled={!p.ready}><Layers/>Satélite {p.satellite&&<Check/>}</button>
          <button aria-pressed={p.night} onClick={p.onNight}>{p.night?<Moon/>:<Sun/>}Iluminación nocturna {p.night&&<Check/>}</button>
          <button onClick={()=>{p.onExpand();setPanel(null);}}>{p.expanded?<Minimize2/>:<Maximize2/>}{p.expanded?"Salir de pantalla completa":"Pantalla completa"}</button>
          <details><summary>Leyenda <ChevronDown/></summary><p>El número agrupa lugares cercanos. Acércate para distinguir sus símbolos y fotos.</p></details>
        </Popover.Content>
      </Popover.Root>
    </div>
    {p.message&&<p role="status" className={styles.notice}>{p.message}</p>}
    {p.walkingPanel}
    {!p.walkingPanel&&!p.routeActive&&!p.detailOpen&&(place ? <article className={styles.place} aria-label={place.name}>
      {place.coverImageUrl && <div className={styles.picture}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={place.coverImageUrl} alt="" decoding="async" />
      </div>}
      <div className={styles.caption}><small><MapPlaceIcon name={place.iconName}/>{place.explore?.position ? `${place.explore.routeName} · Parada ${place.explore.position}` : getMapPlaceCategory(place.category,p.categories).label}</small>
        <h2 ref={heading} tabIndex={-1}>{place.name}</h2><div className={styles.links}><button onClick={p.onRead}>{getPlacePresentation(place) === "essential" ? "Ver información" : "Descubrir"} <ArrowUpRight/></button>
          {p.onWalk ? <button type="button" onClick={()=>p.onWalk?.(place)}><Navigation/>Cómo llegar</button>
            : <NativeDirectionsLink destination={place} destinationLabel={place.name}><Navigation/>Cómo llegar</NativeDirectionsLink>}
        </div></div>
      <button className={styles.dismiss} aria-label="Cerrar información del punto" onClick={closePlace}><X/></button>
    </article>:<button className={styles.city} aria-label={`Explorar ${p.places.length} lugares de ${p.city}`} onClick={()=>setPanel("search")}>
      <span className={styles.kicker}><Compass/> Atlas urbano</span><span className={styles.cityName}>{shortCity}<ArrowDownRight/></span>
      <span className={styles.cityMeta}>{p.places.length} {p.places.length===1?"lugar":"lugares"}{p.filter!=="all"&&filterName?" · "+filterName:""} <span>Explorar <ArrowUpRight/></span></span>
    </button>)}
  </div>;
}
