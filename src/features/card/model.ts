export const CARD_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const CARD_REVISION = /^\d{1,18}$/;
export const cardColors = [
  { value: "#741314", label: "Granate" },
  { value: "#24110E", label: "Cacao" },
  { value: "#263F35", label: "Verde" },
  { value: "#273A55", label: "Azul" },
] as const;

export type CardColor = (typeof cardColors)[number]["value"];
export type CardSettings = {
  displayName: string;
  headline: string;
  phone: string;
  destination: string;
  color: CardColor;
  active: boolean;
};
export type PickyaCard = CardSettings & {
  id: string;
  organization: string;
  revision: string;
  updatedAt: string;
  walletLogo?: string | null;
  walletImage?: string | null;
};
export type CardPanelData = {
  card: PickyaCard | null;
  organization: string;
  website: string | null;
  venueSlug: string;
  citySlug: string | null;
  googleSynced: boolean;
};

export function getCardDestination(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function parseCardSettings(input: unknown): CardSettings | null {
  if (!input || typeof input !== "object") return null;
  const { displayName, headline, phone, destination, color, active } = input as Partial<CardSettings>;
  const selectedColor = cardColors.find((choice) => choice.value === color);
  if (typeof displayName !== "string" || !displayName.trim() || displayName.length > 64 ||
      typeof headline !== "string" || headline.length > 64 ||
      typeof phone !== "string" || phone.length > 30 ||
      typeof destination !== "string" || destination.length > 2048 ||
      typeof active !== "boolean" || !selectedColor) return null;
  const url = getCardDestination(destination);
  if (!url || url.length > 2048) return null;
  const cleanPhone = phone.trim();
  if (cleanPhone && (!/^\+?[0-9 ().-]+$/.test(cleanPhone) || cleanPhone.replace(/[^0-9]/g, "").length < 5)) return null;
  return { displayName: displayName.trim(), headline: headline.trim(), phone: cleanPhone, destination: url, color: selectedColor.value, active };
}

export function cardHref(id: string) {
  return `/card/${id}`;
}
