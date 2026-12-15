"use server";

import { businessAccess } from "@/features/venues/services/business";
import type { Json } from "@/types/database";
import { parseScreenAppearance } from "./appearance";
import { parseScreenSettings, screenVenueId } from "./model";
import { newScreenCode, screenCommand } from "./service";

type ScreenActionResult =
  | { ok: true; revision?: number; code?: string; expiresAt?: string }
  | { ok: false; message: string };

export async function updateScreen(
  venueId: string, operation: "pair" | "save" | "active" | "disconnect" | "appearance", input?: unknown,
): Promise<ScreenActionResult> {
  if (typeof venueId !== "string" || !screenVenueId.test(venueId)) {
    return { ok: false, message: "El comercio no es válido." };
  }
  try {
    const access = await businessAccess(venueId);
    if (access.state !== "ready") return { ok: false, message: "Vuelve a iniciar sesión para gestionar la pantalla." };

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
      case "appearance": {
        const value = input as { revision?: unknown; appearance?: unknown } | null;
        const appearance = parseScreenAppearance(value?.appearance);
        const revision = value?.revision;
        if (!appearance || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
          return { ok:false, message:"Revisa los ajustes de apariencia." };
        }
        payload = { revision, appearance };
        break;
      }
      case "disconnect":
        break;
      default:
        return { ok: false, message: "Esta acción no está disponible." };
    }

    const result = await screenCommand(access.actor, venueId, operation, payload);
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return { ok: false, message: "El cambio no está permitido." };
    }
    if (result.error === "not_ready") {
      return { ok: false, message: "Vincula la pantalla y guarda al menos una pieza antes de activarla." };
    }
    if (result.error === "conflict") {
      return { ok: false, message: "La pantalla cambió en otra sesión. Recarga antes de guardar." };
    }
    if (result.error === "invalid_source") {
      return { ok: false, message: "Alguna foto o promoción ya no está disponible. Actualiza el catálogo de la pantalla." };
    }
    if (result.error === "invalid_appearance") return { ok:false, message:"Revisa los ajustes de apariencia." };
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
