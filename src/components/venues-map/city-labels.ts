import type { ExpressionSpecification, Map as MapboxMap, SymbolLayerSpecification } from "mapbox-gl";
import { pilotCity } from "@/features/cities/identity";

const originalFields = new WeakMap<MapboxMap, Map<string, NonNullable<SymbolLayerSpecification["layout"]>["text-field"]>>();

const { west, south, east, north } = pilotCity.labelBounds;

export function officialCityLabel(fallback: ExpressionSpecification | string): ExpressionSpecification {
  return ["case",
    ["all", ["==", ["get", "class"], "settlement"],
      ["match", ["downcase", ["coalesce", ["get", "name_es"], ["get", "name"], ["get", "name_en"], ""]],
        [...pilotCity.mapAliases], true, false],
      ["within", { type: "Polygon", coordinates: [[[west, south], [east, south],
        [east, north], [west, north], [west, south]]] }]],
    pilotCity.name, fallback,
  ];
}

export function applyCityLabelNames(map: MapboxMap) {
  const originals = originalFields.get(map) ?? new Map();
  originalFields.set(map, originals);
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== "symbol" || layer["source-layer"] !== "place_label" ||
      !layer.id.startsWith("settlement-") || layer.id.includes("subdivision")) continue;
    const field = originals.get(layer.id) ?? layer.layout?.["text-field"];
    if (!field) continue;
    originals.set(layer.id, field);
    // Streets uses expressions for place labels. Token strings need a data expression
    // when nested in a case, because Mapbox expands tokens only at the top level.
    const fallback = typeof field === "string" && field.includes("{")
      ? ["coalesce", ["get", "name_es"], ["get", "name"], ["get", "name_en"], ""]
      : field;
    map.setLayoutProperty(layer.id, "text-field", officialCityLabel(fallback as ExpressionSpecification | string));
  }
}
