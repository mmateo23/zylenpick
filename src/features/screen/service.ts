import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import { labelScreenProducts } from "@/features/venues/services/commerce-display";
import { encodeScreenCode, type ScreenManifest, type ScreenPanel } from "./model";

const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");

export function newScreenCode() {
  const code = encodeScreenCode(randomBytes(12));
  return { code, hash: digest(code) };
}

export async function screenCommand(
  actorId: string, venueId: string, operation: "read" | "pair" | "save" | "active" | "disconnect",
  payload: Json = {},
) {
  const { data, error } = await createSupabaseAdminClient().rpc("manage_venue_screen", {
    p_actor_id: actorId, p_venue_id: venueId, p_operation: operation, p_payload: payload,
  });
  if (error) throw new Error("Pickya Screen temporalmente no disponible.");
  return data;
}

export async function getScreenPanel(actorId: string, venueId: string) {
  const panel = await screenCommand(actorId, venueId, "read") as ScreenPanel | null;
  const preview = panel?.sources.find(source => source.id === panel.playlist[0]?.sourceId);
  if (preview) await labelScreenProducts([preview]);
  return panel;
}

export async function redeemScreenCode(code: string) {
  const token = randomBytes(32).toString("hex");
  const { data, error } = await createSupabaseAdminClient().rpc("pair_venue_screen", {
    p_pairing_hash: digest(code), p_device_hash: digest(token),
  });
  if (error) throw new Error("No se ha podido vincular la pantalla.");
  return data ? token : null;
}

export async function getScreenManifest(token: string): Promise<ScreenManifest | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const { data, error } = await createSupabaseAdminClient().rpc("read_venue_screen", {
    p_device_hash: digest(token),
  });
  if (error) throw new Error("Pantalla temporalmente no disponible.");
  const manifest = data as ScreenManifest | null;
  if (manifest?.state === "playing") await labelScreenProducts(manifest.slides);
  return manifest;
}
