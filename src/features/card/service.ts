import "server-only";

import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import type { CardPanelData, PickyaCard } from "./model";

export class CardSetupRequired extends Error {}

function cardDatabase() {
  // Pass downloads must see the latest saved revision, even after a revocation.
  return createSupabaseAdminClient((input, init) => fetch(input, { ...init, cache: "no-store" }));
}

export async function cardCommand(actorId: string, venueId: string, operation: "read" | "save", payload: Json = {}) {
  const { data, error } = await cardDatabase().rpc("manage_venue_card", {
    p_actor_id: actorId, p_venue_id: venueId, p_operation: operation, p_payload: payload,
  });
  if (error?.code === "PGRST202" || error?.code === "42883" || error?.code === "42P01") {
    throw new CardSetupRequired("Configuración de Card pendiente.");
  }
  if (error) throw new Error("Pickya Card temporalmente no disponible.");
  return data;
}

export async function getCardPanel(actorId: string, venueId: string) {
  return await cardCommand(actorId, venueId, "read") as CardPanelData | null;
}

export async function readCard(id: string) {
  const { data, error } = await cardDatabase().rpc("read_venue_card", { p_card_id: id });
  if (error?.code === "PGRST202" || error?.code === "42883" || error?.code === "42P01") return null;
  if (error) throw new Error("No se pudo leer la tarjeta.");
  return data as (PickyaCard & { venueId?: string }) | null;
}

export async function cardGoogleLease(
  id: string, lease: string, operation: "claim" | "finish" | "release", revision: string | null = null,
) {
  const { data, error } = await cardDatabase().rpc("sync_venue_card_google", {
    p_card_id: id, p_lease: lease, p_operation: operation, p_revision: revision,
  });
  if (error) throw new Error("No se pudo verificar el estado de Google Wallet.");
  return data as { state: "busy" | "synced" | "claimed" | "stale" | "released"; card?: PickyaCard } | null;
}

const hashDevice = (device: string) => createHash("sha256").update(device).digest("hex");

export async function appleRegistration(
  operation: "register" | "unregister" | "invalid_token" | "tokens", id: string,
  device: string | null = null, pushToken: string | null = null,
) {
  const { data, error } = await cardDatabase().rpc("venue_card_apple_registration", {
    p_operation: operation, p_card_id: id, p_device_hash: device ? hashDevice(device) : null, p_push_token: pushToken,
  });
  if (error) throw new Error("No se pudo actualizar el registro de Apple Wallet.");
  return data;
}

export async function appleCardUpdates(device: string, since: string | null) {
  const { data, error } = await cardDatabase().rpc("venue_card_apple_updates", {
    p_device_hash: hashDevice(device), p_since: since,
  });
  if (error) throw new Error("No se pudieron consultar las actualizaciones de Apple Wallet.");
  return data as { serialNumbers: string[]; lastUpdated: string } | null;
}
