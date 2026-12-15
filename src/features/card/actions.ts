"use server";

import { businessAccess } from "@/features/venues/services/business";
import { appleCardConfig, cardAvailability, googleCardConfig } from "./config";
import { notifyAppleCard } from "./apple-wallet";
import { syncGoogleCard } from "./google-wallet";
import { CARD_ID, CARD_REVISION, parseCardSettings, type PickyaCard } from "./model";
import { cardCommand, getCardPanel } from "./service";

type UpdateResult =
  | { ok: true; card: PickyaCard; pending: string[] }
  | { ok: false; message: string };

async function refreshWallets(card: PickyaCard) {
  const availability = cardAvailability();
  const apple = availability.apple ? appleCardConfig() : null;
  const google = availability.google ? googleCardConfig() : null;

  const results = await Promise.allSettled([
    apple ? notifyAppleCard(card.id, apple) : true,
    google ? syncGoogleCard(card.id, google) : true,
  ]);
  return results.flatMap((result, index) =>
    result.status === "fulfilled" && result.value ? [] : [index === 0 ? "Apple Wallet" : "Google Wallet"]);
}

export async function saveVenueCard(venueId: string, revision: string, input: unknown): Promise<UpdateResult> {
  if (typeof venueId !== "string" || !CARD_ID.test(venueId) ||
      typeof revision !== "string" || !CARD_REVISION.test(revision)) {
    return { ok: false, message: "Vuelve a abrir la tarjeta antes de editarla." };
  }
  const settings = parseCardSettings(input);
  if (!settings) return { ok: false, message: "Revisa el nombre, el teléfono y el enlace HTTPS de la tarjeta." };

  try {
    const access = await businessAccess(venueId);
    if (access.state !== "ready") return { ok: false, message: "Vuelve a iniciar sesión para editar la tarjeta." };
    const raw = await cardCommand(access.actor, venueId, "save", { ...settings, revision });
    const result = raw as { card?: PickyaCard; error?: string } | null;
    if (result?.error === "conflict") return { ok: false, message: "La tarjeta cambió en otra sesión. Recarga antes de guardar." };
    if (!result?.card) return { ok: false, message: "No se ha podido guardar esta tarjeta." };
    return { ok: true, card: result.card, pending: await refreshWallets(result.card) };
  } catch {
    return { ok: false, message: "No se ha podido confirmar el cambio. Recarga para comprobarlo." };
  }
}

export async function retryVenueCardWallets(venueId: string): Promise<UpdateResult> {
  if (typeof venueId !== "string" || !CARD_ID.test(venueId)) return { ok: false, message: "El comercio no es válido." };
  try {
    const access = await businessAccess(venueId);
    const panel = access.state === "ready" ? await getCardPanel(access.actor, venueId) : null;
    if (!panel?.card) return { ok: false, message: "Guarda la tarjeta antes de sincronizarla." };
    return { ok: true, card: panel.card, pending: await refreshWallets(panel.card) };
  } catch {
    return { ok: false, message: "No se ha podido sincronizar la tarjeta." };
  }
}
