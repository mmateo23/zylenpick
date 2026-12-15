import "server-only";

import { getAdminSessionState } from "@/features/admin/services/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import type { Database } from "@/types/database";
import { parseScoutBatch, ScoutInputError, type ScoutRecord } from "./scout-import";

type EventRow = Database["public"]["Tables"]["agenda_events"]["Row"];
export type AgendaState = EventRow["state"];
export const agendaLabels: Record<AgendaState, string> = {
  pending: "Por revisar", approved: "Aprobado", published: "Publicado", discarded: "Archivado",
};
const scoutLabels: Record<ScoutRecord["status"], string> = {
  verified: "Verificado por Scout", single_source: "Una sola fuente", pending_review: "Revisión de fuentes pendiente", cancelled: "Cancelado",
};
export function scoutStatusLabel(record: ScoutRecord) {
  // Older imported files can carry the archive reason in the audit note only.
  if (record.status === "cancelled" && (record.archive_reason === "duplicate" || /se archiva como duplicado/i.test(record.notes ?? ""))) {
    return "Duplicado archivado";
  }
  return scoutLabels[record.status];
}
export type AgendaDraft = {
  title: string; description: string; startsOn: string; endsOn: string;
  startsAt: string | null; endsAt: string | null; locationLabel: string; venueNote: string | null; organizer: string | null;
};
export type ScoutImportResult = { inserted: number; updated: number; unchanged: number; stale: number; withdrawn: number };
export const agendaUnavailable = "La Agenda de Scout necesita la migración y el acceso de servidor en este entorno.";

export async function getAgendaAdmin() {
  const session = await getAdminSessionState();
  return session.authorized ? session.user : null;
}

export async function importScoutEvents(text: string): Promise<ScoutImportResult> {
  const batch = parseScoutBatch(text);
  if (!isSupabaseAdminConfigured()) throw new Error(agendaUnavailable);
  const { data, error } = await createSupabaseAdminClient().rpc("import_scout_agenda", {
    p_city_slug: batch.citySlug,
    p_revision_at: batch.revisionAt,
    p_generated_at: batch.generatedAt,
    p_window: batch.window,
    p_rows: batch.rows,
  });
  if (error?.code === "P0002") throw new ScoutInputError("El municipio del lote no figura como ciudad activa de Pickyalo.");
  if (error?.code === "23505") throw new ScoutInputError("El lote entra en conflicto con una revisión o identidad existente. Corrige el lote antes de reenviarlo.");
  if (error) throw new Error(agendaUnavailable);
  return data as ScoutImportResult;
}

export function scoutReviewNeedsNote(record: ScoutRecord) {
  return record.status !== "verified" || record.contradictions.some(({ resolution }) => !resolution || /^pendiente/i.test(resolution));
}
