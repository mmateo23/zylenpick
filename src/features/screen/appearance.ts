export const screenPalettes = [
  { id: "cream", label: "Crema editorial" },
  { id: "burgundy", label: "Granate" },
  { id: "charcoal", label: "Carbón" },
  { id: "natural", label: "Natural" },
  { id: "terracotta", label: "Terracota" },
  { id: "sand", label: "Arena" },
] as const;

export const waitingStyles = [
  { id: "editorial", label: "Editorial" },
  { id: "cinematic", label: "Cinematic" },
  { id: "gastronomic", label: "Gastronomic" },
] as const;

export type ScreenAppearance = {
  palette: typeof screenPalettes[number]["id"] | "brand";
  orientation: "landscape" | "portrait";
  waitingStyle: typeof waitingStyles[number]["id"];
  brandColor?: string;
};

export const defaultAppearance: ScreenAppearance = {
  palette: "cream", orientation: "landscape", waitingStyle: "editorial",
};

export function parseScreenAppearance(value: unknown): ScreenAppearance | null {
  if (!value || typeof value !== "object") return null;
  const { palette, orientation, waitingStyle, brandColor } = value as Partial<ScreenAppearance>;
  if (palette !== "brand" && !screenPalettes.some(option => option.id === palette)) return null;
  if (orientation !== "portrait" && orientation !== "landscape") return null;
  if (!waitingStyles.some(option => option.id === waitingStyle)) return null;
  if (palette === "brand" && !["#741314","#24110E","#263F35","#273A55"].includes(brandColor ?? "")) return null;
  return { palette: palette!, orientation, waitingStyle: waitingStyle!, ...(palette === "brand" ? {brandColor} : {}) };
}

export function screenPairingUrl(origin: string) {
  try {
    const url = new URL(origin);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return new URL("/screen", url.origin).href;
  } catch { return null; }
}
