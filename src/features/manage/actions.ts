"use server";

import { revalidateManagedCatalogue } from "./revalidate";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapManagedVenue } from "./service";
import { isManageChange, MANAGE_TOKEN_PATTERN } from "./validation";
import type { ManageResult } from "./types";

export async function updateManagedVenue(token: string, change: unknown): Promise<ManageResult> {
  if (typeof token !== "string" || !MANAGE_TOKEN_PATTERN.test(token) || !isManageChange(change)) {
    return { ok: false, message: "El cambio no es válido. Revisa los datos." };
  }
  try {
    const { data, error } = await createSupabaseAdminClient().rpc("update_venue_management", {
      p_token: token, p_change: change,
    });
    if (error) return { ok: false, message: "No se ha guardado. Vuelve a intentarlo." };
    if (!data) return { ok: false, expired: true, message: "Este enlace ya no está activo. Pide a Pickyalo el nuevo enlace." };
    const venue = mapManagedVenue(data);
    revalidateManagedCatalogue(venue);
    return { ok: true, venue };
  } catch {
    return { ok: false, message: "No se ha podido confirmar el cambio. Comprueba tu conexión y recarga." };
  }
}
