import type { ExpressionSpecification, Map as MapboxMap } from "mapbox-gl";

export type UrbanDirection = "atlas" | "open-world" | "cinematic";

export function readUrbanDirection(value: unknown): UrbanDirection | undefined {
  if (value === "atlas" || value === "open-world" || value === "cinematic") return value;
}

// Each pair shares a hierarchy across the map's day/night switch.
const inks = {
  atlas: {
    day: ["#eee8d8", "#a9bb95", "#80a5a9", "#c5b7a5", "#9d8e80", "#faf5e8", "#473730", "#b99e8e"],
    night: ["#28292c", "#405243", "#315963", "#60585a", "#756668", "#777676", "#f7e6cc", "#a18b84"],
  },
  "open-world": {
    day: ["#dadfd1", "#83ac96", "#5296a0", "#afb5ac", "#869593", "#edf0df", "#193c41", "#aabcb1"],
    night: ["#20353a", "#315a50", "#185264", "#45595b", "#677976", "#75898a", "#dcefe1", "#76918a"],
  },
  cinematic: {
    day: ["#dcd0bc", "#849985", "#71999b", "#b99f90", "#8d7e78", "#f2dfc8", "#47353b", "#d6b49b"],
    night: ["#202639", "#283f42", "#17324b", "#5b5063", "#645a70", "#726b7a", "#f6dfc9", "#ae8790"],
  },
};

/** Recolour native Streets geometry while preserving its zoom-dependent widths and filters. */
export function paintUrbanDirection(map: MapboxMap, style: UrbanDirection, night: boolean) {
  const [ground, green, river, block, edge, street, ink, roof] = inks[style][night ? "night" : "day"];
  const quiet = style === "open-world";
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id;
    if (id.startsWith("pickyalo-")) continue;
    if (layer.type === "background") map.setPaintProperty(id, "background-color", ground);
    if (layer.type === "fill") {
      if (id === "landuse") {
        map.setPaintProperty(id, "fill-color", ["match", ["get", "class"],
          ["park", "grass", "wood", "scrub", "agriculture", "cemetery", "pitch", "golf"], green, ground]);
      } else {
        const color = id.includes("water") ? river : /park|landcover/.test(id) ? green
          : id.includes("building") ? block : /road|pedestrian/.test(id) ? street : ground;
        map.setPaintProperty(id, "fill-color", color);
      }
      if (id === "building") map.setPaintProperty(id, "fill-outline-color", edge);
    }
    if (layer.type === "line") {
      const road = /^(road|bridge|tunnel)-/.test(id);
      map.setPaintProperty(id, "line-color", id.includes("water") ? river : road && !id.includes("case") ? street : edge);
      if (road && /primary|motorway|trunk|major-link|secondary-tertiary/.test(id)) {
        map.setPaintProperty(id, "line-opacity", id.includes("case") ? 0.18 : 0.62);
      }
    }
    if (layer.type === "circle" && id.startsWith("turning-feature")) {
      map.setPaintProperty(id, "circle-color", street);
      map.setPaintProperty(id, "circle-stroke-width", 0);
      map.setPaintProperty(id, "circle-opacity", id.endsWith("outline") ? 0 : 0.52);
    }
    if (layer.type === "symbol") {
      if (layer.layout?.["text-field"]) {
        map.setPaintProperty(id, "text-color", ink);
        map.setPaintProperty(id, "text-halo-color", ground);
        map.setPaintProperty(id, "text-halo-width", 1.15);
      }
      if (/oneway-arrow|road-number-shield|road-exit-shield|building-number/.test(id)) {
        map.setLayerZoomRange(id, Math.max(layer.minzoom ?? 0, quiet ? 18 : 17), layer.maxzoom ?? 24);
      }
      if (id === "poi-label" || id === "road-label") {
        const start = quiet ? 15.65 : 14.6;
        const opacity: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], start - 1, 0, start + 1, 0.8, 18, 1];
        map.setPaintProperty(id, "text-opacity", opacity);
        if (layer.layout?.["icon-image"]) map.setPaintProperty(id, "icon-opacity", opacity);
      }
    }
  }
  const buildings = "pickyalo-urban-buildings";
  if (map.getLayer(buildings)) {
    map.setPaintProperty(buildings, "fill-extrusion-color", ["interpolate", ["linear"],
      ["to-number", ["get", "height"], 0], 0, block, 22, roof]);
    map.setPaintProperty(buildings, "fill-extrusion-opacity", style === "cinematic" ? 0.96 : 0.72);
  }
  map.setLight({anchor:"map", color: night ? "#ffd9bc" : "#fff3df",
    intensity: style === "cinematic" ? 0.64 : 0.42, position:[1.4, style === "cinematic" ? 270 : 150, 57]});
}
