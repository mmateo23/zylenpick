"use server";

import { refresh } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { agendaUnavailable, getAgendaAdmin, importScoutEvents, type AgendaDraft, type ScoutImportResult } from "./agenda-admin";
import { refreshPublicAgenda } from "./agenda-cache";
import { MAX_SCOUT_BYTES, ScoutInputError, scoutDate, scoutText, scoutTime } from "./scout-import";

type ImportState = { error?: string; result?: ScoutImportResult };
type ReviewState = { error?: string; message?: string };

export async function uploadScoutAgenda(_state: ImportState, form: FormData): Promise<ImportState> {
  if (!await getAgendaAdmin()) return { error: "Se necesita acceso de administración." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX_SCOUT_BYTES) return { error: "Selecciona un JSON de hasta 512 KiB." };
  try {
    const result = await importScoutEvents(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
    if (result.withdrawn) refreshPublicAgenda();
    refresh();
    return { result };
  } catch (error) {
    if (error instanceof ScoutInputError) return { error: error.message };
    if (error instanceof TypeError) return { error: "El archivo debe estar en UTF-8." };
    return { error: agendaUnavailable };
  }
}

function readDraft(form: FormData): AgendaDraft {
  const input = (key: string) => String(form.get(key) ?? "").trim();
  const startsOn = scoutDate(input("startsOn"), "fecha de inicio");
  const endsOn = input("endsOn") ? scoutDate(input("endsOn"), "fecha de fin") : startsOn;
  if (endsOn < startsOn) throw new ScoutInputError("La fecha de fin debe ser igual o posterior al inicio.");
  return {
    title: scoutText(input("title"), "título", 220),
    description: scoutText(input("description"), "descripción", 6000),
    startsOn, endsOn,
    startsAt: input("startsAt") ? scoutTime(input("startsAt"), "hora de inicio") : null,
    endsAt: input("endsAt") ? scoutTime(input("endsAt"), "hora de fin") : null,
    locationLabel: scoutText(input("locationLabel"), "lugar", 240),
    venueNote: input("venueNote") ? scoutText(input("venueNote"), "dirección", 350) : null,
    organizer: input("organizer") ? scoutText(input("organizer"), "organizador", 320) : null,
  };
}

export async function reviewScoutEvent(_state: ReviewState, form: FormData): Promise<ReviewState> {
  const admin = await getAgendaAdmin();
  if (!admin) return { error: "Se necesita acceso de administración." };
  const id = String(form.get("id"));
  const revision = Number(form.get("revision"));
  const action = String(form.get("intent"));
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) || !Number.isSafeInteger(revision)
    || revision < 1 || revision > 2147483647 || !["approve", "publish", "discard", "reopen"].includes(action)) {
    return { error: "Acción inválida." };
  }
  try {
    const note = String(form.get("note") ?? "").trim();
    if (note) scoutText(note, "nota de revisión", 2400);
    const { data, error } = await createSupabaseAdminClient().rpc("review_scout_agenda", {
      p_id: id, p_revision: revision, p_actor: admin.id, p_action: action,
      p_draft: action === "approve" ? readDraft(form) : null,
      p_note: note || undefined,
    });
    if (error) return { error: agendaUnavailable };
    if (!data) return { error: "Comprueba la nota de revisión o recarga la ficha: su estado pudo haber cambiado." };
    if (action === "publish" || action === "discard") refreshPublicAgenda();
    refresh();
    return { message: "Cambios guardados." };
  } catch (error) {
    return { error: error instanceof ScoutInputError ? error.message : agendaUnavailable };
  }
}
