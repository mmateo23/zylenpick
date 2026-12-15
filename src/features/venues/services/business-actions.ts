"use server";

import { isManageChange } from "@/features/manage/validation";
import { revalidateManagedCatalogue } from "@/features/manage/revalidate";
import { isBusinessScheduleChange } from "@/features/venues/business-schedule";
import { businessAccess } from "./business";
import { BusinessCatalogueSetupRequired, businessCatalogueCommand } from "./business-catalogue";

export async function saveBusinessCatalogue(venueId: string, change: unknown) {
  if (typeof venueId !== "string" || (!isManageChange(change) && !isBusinessScheduleChange(change))) {
    return { ok: false, message: "Revisa los datos del cambio." } as const;
  }
  const access = await businessAccess(venueId);
  if (access.state !== "ready") {
    return { ok: false, message: "Tu cuenta ya no puede gestionar este comercio." } as const;
  }
  try {
    const venue = await businessCatalogueCommand(access.actor, access.venue.id, change);
    if (!venue) return { ok: false, message: "Tu cuenta ya no puede gestionar este comercio." } as const;
    revalidateManagedCatalogue(venue);
    return { ok: true, venue } as const;
  } catch (error) {
    return {
      ok: false,
      message: error instanceof BusinessCatalogueSetupRequired ? "La edición está pendiente de configuración." :
        "No se pudo confirmar el cambio. Revisa los datos y vuelve a intentarlo.",
    } as const;
  }
}
