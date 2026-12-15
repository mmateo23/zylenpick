import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapManagedVenue } from "@/features/manage/service";
import type { ManagedVenue } from "@/features/manage/types";
import type { Json } from "@/types/database";

export type BusinessCatalogue = ManagedVenue & {
  address: string | null;
  phone: string | null;
  website: string | null;
  logo: string | null;
  cover: string | null;
  qr: boolean;
};

export class BusinessCatalogueSetupRequired extends Error {}

export async function businessCatalogueCommand(actorId: string, venueId: string, change?: Json) {
  const db = createSupabaseAdminClient((url, init) => fetch(url, { ...init, cache: "no-store" }));
  const { data, error } = await db.rpc("manage_business_catalogue", {
    p_actor_id: actorId, p_venue_id: venueId, p_change: change ?? null,
  });
  if (error?.code === "PGRST202" || error?.code === "42883") throw new BusinessCatalogueSetupRequired();
  if (error) throw new Error("No se pudo consultar la gestión del comercio.");
  return data ? mapManagedVenue(data) as BusinessCatalogue : null;
}
