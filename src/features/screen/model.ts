import type { ScreenAppearance } from "./appearance";

export const MAX_SCREEN_ITEMS = 40;
export const SCREEN_POLL_MS = 10_000;
export const SCREEN_LEASE_MS = 35_000;
export const SCREEN_URL = "/screen";
export const SCREEN_DEVICE_API = "/api/screen/device";

export type ScreenSource = {
  id: string;
  kind: "photo" | "product" | "promotion";
  title: string;
  imageUrl: string;
  brand: string | null;
  merchant?: string;
  price?: string | null;
  startsAt: string | null;
  endsAt: string | null;
};

export type ScreenItem = { sourceId: string; seconds: number };
export type ScreenSettings = {
  playlist: ScreenItem[];
  startsAt: string | null;
  endsAt: string | null;
  revision: number;
};
export type ScreenPanel = ScreenSettings & {
  active: boolean;
  paired: boolean;
  lastSeenAt: string | null;
  pairingExpiresAt: string | null;
  sources: ScreenSource[];
  appearance?: ScreenAppearance | null;
};
export type ScreenSlide = Omit<ScreenSource, "startsAt"> & { seconds: number };
export type ScreenManifest = {
  state: "playing" | "paused" | "scheduled" | "empty";
  placement: "venue";
  slides: ScreenSlide[];
  serverTime: string;
  appearance?: ScreenAppearance | null;
  waitingImages?: string[];
};

export const screenVenueId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function encodeScreenCode(random: Uint8Array) {
  return Array.from(random, (byte) => codeAlphabet[byte & 31]).join("");
}

export function normalizeScreenCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 32) return null;
  const code = value.toUpperCase().replace(/[\s-]/g, "");
  return code.length === 12 && Array.from(code).every((letter) => codeAlphabet.includes(letter)) ? code : null;
}

function isScreenItem(item: unknown): item is ScreenItem {
  if (!item || typeof item !== "object" || !("sourceId" in item) || !("seconds" in item)) return false;
  const { sourceId, seconds } = item;
  if (typeof sourceId !== "string" || typeof seconds !== "number" ||
      !Number.isInteger(seconds) || seconds < 3 || seconds > 120) return false;
  const [kind, id, extra] = sourceId.split(":");
  if (!id || extra !== undefined) return false;
  if (kind === "photo") return id === "cover" || id === "qr";
  return (kind === "product" || kind === "promotion") && screenVenueId.test(id);
}

function isScreenInstant(value: unknown): value is string | null {
  return value === null || (typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value);
}

export function parseScreenSettings(input: unknown): ScreenSettings | null {
  if (!input || typeof input !== "object") return null;
  const { playlist, startsAt, endsAt, revision } = input as Partial<ScreenSettings>;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
      !Array.isArray(playlist) || playlist.length > MAX_SCREEN_ITEMS || !playlist.every(isScreenItem) ||
      new Set(playlist.map((item) => item.sourceId)).size !== playlist.length ||
      !isScreenInstant(startsAt) || !isScreenInstant(endsAt) ||
      (startsAt && endsAt && startsAt >= endsAt)) return null;
  return { playlist: playlist.map(({ sourceId, seconds }) => ({ sourceId, seconds })), startsAt, endsAt, revision };
}

export function localScreenDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function parseLocalScreenDateTime(value: string) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localScreenDateTime(date.toISOString()) !== value) {
    throw new Error("Revisa la fecha y hora de programación.");
  }
  return date.toISOString();
}

export function visibleScreenSlides(manifest: ScreenManifest, serverTime: number) {
  if (manifest.state !== "playing") return [];
  return manifest.slides.filter((slide) => !slide.endsAt || Date.parse(slide.endsAt) > serverTime);
}

// Each slot still belongs to the scheduled slide. No changes to order or timing.
export type ScreenPiece = Omit<ScreenSource, "startsAt">;

export function screenLayout(sources: ScreenPiece[], current: ScreenPiece) {
  if (current.kind !== "product") return { layout: current.kind, products: [] };
  const products = sources.filter(item => item.kind === "product");
  const index = products.findIndex(item => item.id === current.id);
  const layout: "menu" | "showcase" | "hero" = index % 3 === 1 ? "menu" : index % 3 === 2 ? "showcase" : "hero";
  const count = layout === "menu" ? 4 : layout === "showcase" ? 3 : 1;
  return { layout, products: products.slice(index).concat(products.slice(0, index)).slice(0, count) };
}
