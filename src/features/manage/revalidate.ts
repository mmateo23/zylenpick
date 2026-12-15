import "server-only";

import { revalidatePath } from "next/cache";
import type { ManagedVenue } from "./types";

export function revalidateManagedCatalogue(venue: Pick<ManagedVenue, "id" | "slug" | "citySlug">) {
  for (const path of ["/", "/platos", "/mapa", "/zonas", "/cities", `/q/${venue.slug}`,
    `/panel/locales/${venue.id}`, `/panel/locales/${venue.id}/platos`, "/panel/platos"]) {
    revalidatePath(path);
  }
  if (venue.citySlug) {
    for (const prefix of ["/zonas", "/cities"]) {
      revalidatePath(`${prefix}/${venue.citySlug}`);
      revalidatePath(`${prefix}/${venue.citySlug}/venues/${venue.slug}`);
    }
  }
}
