export const pilotCity = {
  slug: "talavera-de-la-reina",
  name: "Talavera de la Reina",
  mapAliases: ["talavera", "talavera de la reina"],
  // Urban label area around the official gazetteer point, not the municipality boundary.
  labelBounds: { west: -4.88, south: 39.928, east: -4.785, north: 39.994 },
} as const;

export function cityDisplayName(slug: string | null | undefined, name: string) {
  return slug === pilotCity.slug ? pilotCity.name : name;
}
