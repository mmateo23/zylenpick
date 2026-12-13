import type { Map as MapboxMap, Marker, GeoJSONSource, MapMouseEvent } from "mapbox-gl";
import type { PublicMapPlace } from "@/features/map-places/types";
import { hideLandmark, refreshLandmarkMarkers } from "./landmark-marker";

export function frameUrbanPlace(map: MapboxMap, place: PublicMapPlace, perspective: boolean) {
  const mobile = map.getContainer().clientWidth < 720;
  map.easeTo({
    center: [place.longitude, place.latitude],
    zoom: Math.max(map.getZoom(), 15.65),
    pitch: perspective ? 38 : 0,
    offset: mobile ? [0, -55] : [70, -12],
    duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 680,
  });
}

export function paintUrbanAtlas(map: MapboxMap, night: boolean) {
  const paper = night ? "#222939" : "#ebe4cd";
  const park = night ? "#29473f" : "#afc6a9";
  const water = night ? "#0d3a4b" : "#65a5b1";
  const block = night ? "#393342" : "#d6c3a9";
  const edge = night ? "#514050" : "#c2a48b";
  const street = night ? "#717083" : "#fff9e8";
  const major = night ? "#e3ad84" : "#e5ba7a";
  const layers = map.getStyle().layers ?? [];
  for (const layer of layers) {
    const id = layer.id;
    if (id.startsWith("pickyalo-")) continue;
    if (layer.type === "background") map.setPaintProperty(id, "background-color", paper);
    if (layer.type === "fill") {
      const color = /water/.test(id) ? water : /landuse|park|landcover/.test(id) ? park : /building/.test(id) ? block : paper;
      map.setPaintProperty(id, "fill-color", color);
      if (/building/.test(id)) map.setPaintProperty(id,"fill-outline-color",edge);
    }
    if (layer.type === "line") {
      const color = /water/.test(id) ? water : /case|outline/.test(id) ? edge : /motorway|trunk|primary/.test(id) ? major : street;
      map.setPaintProperty(id, "line-color", color);
    }
    if (layer.type === "symbol" && layer.layout?.["text-field"]) {
      if (/poi-label|road-label|natural-line-label/.test(id)) {
        const threshold = id.includes("poi") ? 15.4 : 14;
        map.setPaintProperty(id,"text-opacity",["interpolate",["linear"],["zoom"],threshold-1,0,threshold,0.82,17,1]);
        if (layer.layout?.["icon-image"]) map.setPaintProperty(id,"icon-opacity",["interpolate",["linear"],["zoom"],threshold-1,0,threshold,0.8]);
      }
      if (id.includes("label") && JSON.stringify(layer.layout["text-field"]).includes("name_en")) {
        map.setLayoutProperty(id,"text-field",["coalesce",["get","name_es"],["get","name"],["get","name_en"]]);
      }
      map.setPaintProperty(id, "text-color", night ? "#f5dfc5" : "#403b3b");
      map.setPaintProperty(id, "text-halo-color", night ? "#222437" : "#fff3d9");
      map.setPaintProperty(id, "text-halo-width", 1.35);
    }
  }
  if (map.getSource("composite") && !map.getLayer("pickyalo-urban-buildings")) {
    map.addLayer({
      id:"pickyalo-urban-buildings", source:"composite", "source-layer":"building",
      type:"fill-extrusion", minzoom:14.5, filter:["==",["get","extrude"],"true"],
      paint:{
        "fill-extrusion-height":["interpolate",["linear"],["zoom"],14.5,0,16,["to-number",["get","height"],0]],
        "fill-extrusion-base":["to-number",["get","min_height"],0],
        "fill-extrusion-opacity":0.76,
      },
    },layers.find(layer=>layer.type==="symbol")?.id);
  }
  if (map.getLayer("pickyalo-urban-buildings")) map.setPaintProperty("pickyalo-urban-buildings","fill-extrusion-color",night?"#655166":"#c7ae94");
  map.setLight({anchor:"map",color:night?"#ffced2":"#fff0cf",intensity:night?0.34:0.48,position:[1.2,night?245:155,48]});
}

const sourceId = "pickyalo-urban-places";
const circles = sourceId+"-clusters";
const counts = sourceId+"-counts";

// The worker clusters the published coordinates. Only visible singletons need DOM symbols.
export function mountUrbanPlaces(map: MapboxMap, createMarker: (place: PublicMapPlace) => Marker, dispose: (marker: Marker) => void) {
  const data = (places: PublicMapPlace[]) => ({
    type:"FeatureCollection" as const,
    features:places.map(p=>({type:"Feature" as const,properties:{id:p.id},geometry:{type:"Point" as const,coordinates:[p.longitude,p.latitude]}})),
  });
  let byId = new Map<string,PublicMapPlace>();
  const markers = new Map<string,Marker>();
  let selected: string | undefined;
  map.addSource(sourceId,{type:"geojson",data:data([]),cluster:true,clusterMaxZoom:14,clusterRadius:40});
  map.addLayer({id:circles,source:sourceId,type:"circle",filter:["has","point_count"],paint:{
    "circle-radius":["step",["get","point_count"],14,6,17],"circle-color":"#641d30","circle-stroke-width":2,"circle-stroke-color":"#ffdfae"
  }});
  map.addLayer({id:counts,source:sourceId,type:"symbol",filter:["has","point_count"],layout:{
    "text-field":["get","point_count_abbreviated"],"text-size":13,"text-allow-overlap":true,
  },paint:{"text-color":"#fff4d9"}});
  function updateLandmarks() {
    refreshLandmarkMarkers(map, Array.from(markers).flatMap(([id, marker]) => {
      const place = byId.get(id);
      return place ? [{ marker, place }] : [];
    }), selected);
  }
  function hideLandmarks() {
    for (const marker of Array.from(markers.values())) hideLandmark(marker);
  }
  function refresh() {
    if (!map.getSource(sourceId) || !map.isSourceLoaded(sourceId)) return;
    const seen = new Set<string>();
    const bounds = map.getBounds();
    for (const feature of map.querySourceFeatures(sourceId,{filter:["!",["has","point_count"]]})) {
      const id = feature.properties?.id;
      const place = byId.get(id);
      if (!place || seen.has(id) || !bounds?.contains([place.longitude,place.latitude])) continue;
      seen.add(id);
      const marker = markers.get(id) ?? createMarker(place);
      markers.set(id,marker);
      const el = marker.getElement();
      el.classList.toggle("is-active",id===selected);
      const detailed = map.getZoom() >= 16;
      el.dataset.detail = detailed ? "photo" : "symbol";
      if (detailed && place.coverImageUrl) {
        const image = el.querySelector("img");
        if (image && !image.hasAttribute("src")) image.src = place.coverImageUrl;
      }
    }
    for (const [id,marker] of Array.from(markers)) if (!seen.has(id)) { dispose(marker); markers.delete(id); }
    updateLandmarks();
  }
  function expand(event: MapMouseEvent) {
    const hit = map.queryRenderedFeatures(event.point,{layers:[circles]})[0];
    if (!hit || hit.geometry.type!=="Point") return;
    const center = hit.geometry.coordinates as [number,number];
    map.getSource<GeoJSONSource>(sourceId)?.getClusterExpansionZoom(hit.properties?.cluster_id,(err,zoom)=>{
      if (!err && zoom!=null && map.getSource(sourceId)) map.easeTo({center,zoom:zoom+0.12,duration:matchMedia("(prefers-reduced-motion: reduce)").matches?0:450});
    });
  }
  const pointer = () => {map.getCanvas().style.cursor="pointer";};
  const reset = () => {map.getCanvas().style.cursor="";};
  map.on("click",circles,expand).on("mouseenter",circles,pointer).on("mouseleave",circles,reset).on("idle",refresh).on("moveend",refresh).on("movestart",hideLandmarks);
  return {
    update(places:PublicMapPlace[]) {
      byId = new Map(places.map(p=>[p.id,p]));
      map.getSource<GeoJSONSource>(sourceId)?.setData(data(places));
    },
    select(id?: string) { selected=id; for(const [key,marker] of Array.from(markers)) marker.getElement().classList.toggle("is-active",key===id); updateLandmarks(); },
    destroy() {
      map.off("click",circles,expand).off("mouseenter",circles,pointer).off("mouseleave",circles,reset).off("idle",refresh).off("moveend",refresh).off("movestart",hideLandmarks);
      for(const marker of Array.from(markers.values())) dispose(marker);
      if(map.getLayer(counts)) map.removeLayer(counts);
      if(map.getLayer(circles)) map.removeLayer(circles);
      if(map.getSource(sourceId)) map.removeSource(sourceId);
    }
  };
}
