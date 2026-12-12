"use server";

import { getCurrentUser } from "@/features/auth/services/auth-service";
import type { Json } from "@/types/database";
import { parseScreenSettings, screenVenueId } from "./model";
import { newScreenCode, screenCommand } from "./service";

type ScreenActionResult =
  | { ok: true; revision?: number; code?: string; expiresAt?: string }
  | { ok: false; message: string };

export async function updateScreen(
  venueId: string, operation: "pair" | "save" | "active" | "disconnect", input?: unknown,
): Promise<ScreenActionResult> {
  if (typeof venueId !== "string" || !screenVenueId.test(venueId)) {
    return { ok: false, message: "El comercio no es válido." };
  }
  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, message: "Vuelve a iniciar sesión para gestionar la pantalla." };

    let payload: Json = {};
    let code: string | undefined;
    switch (operation) {
      case "pair": {
        const pairing = newScreenCode();
        code = pairing.code;
        payload = { hash: pairing.hash };
        break;
      }
      case "active":
        if (typeof input !== "boolean") return { ok: false, message: "Revisa el estado de la pantalla." };
        payload = { active: input };
        break;
      case "save": {
        const settings = parseScreenSettings(input);
        if (!settings) return { ok: false, message: "Revisa el orden, la duración y las fechas." };
        payload = settings;
        break;
      }
      case "disconnect":
        break;
      default:
        return { ok: false, message: "Esta acción no está disponible." };
    }

    const result = await screenCommand(user.id, venueId, operation, payload);
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return { ok: false, message: "El cambio no está permitido." };
    }
    if (result.error === "not_ready") {
      return { ok: false, message: "Vincula la pantalla y guarda al menos una pieza antes de activarla." };
    }
    if (result.error === "conflict") {
      return { ok: false, message: "La lista cambió en otra sesión. Recarga antes de guardar." };
    }
    if (result.error === "invalid_source") {
      return { ok: false, message: "Alguna foto o promoción ya no está disponible. Actualiza el catálogo de la pantalla." };
    }
    if (result.ok !== true) return { ok: false, message: "No se ha guardado el cambio." };
    return {
      ok: true,
      revision: typeof result.revision === "number" ? result.revision : undefined,
      code,
      expiresAt: typeof result.expiresAt === "string" ? result.expiresAt : undefined,
    };
  } catch {
    return { ok: false, message: "No se ha podido conectar con Pickya Screen. Inténtalo de nuevo." };
  }
}
