import { createHash, timingSafeEqual } from "node:crypto";
import { importScoutEvents } from "@/features/events/agenda-admin";
import { refreshPublicAgenda } from "@/features/events/agenda-cache";
import { MAX_SCOUT_BYTES, ScoutInputError } from "@/features/events/scout-import";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function tokenMatches(header: string | null, secret: string) {
  if (!header?.startsWith("Bearer ")) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header.slice(7)), digest(secret));
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_SCOUT_BYTES) return null;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const secret = process.env.PICKYALO_SCOUT_AGENDA_TOKEN;
  if (!secret || secret.length < 32) return reply({ error: "Importación automatizada desactivada." }, 503);
  if (!tokenMatches(request.headers.get("authorization"), secret)) return reply({ error: "Acceso denegado." }, 401);
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") return reply({ error: "Envía application/json." }, 415);
  if (Number(request.headers.get("content-length")) > MAX_SCOUT_BYTES) return reply({ error: "Lote demasiado grande." }, 413);
  let text: string | null;
  try { text = await readBody(request); } catch { return reply({ error: "El lote debe estar en UTF-8." }, 400); }
  if (text === null) return reply({ error: "Lote demasiado grande." }, 413);
  try {
    const result = await importScoutEvents(text);
    if (result.withdrawn) refreshPublicAgenda();
    return reply(result);
  } catch (error) {
    if (error instanceof ScoutInputError) return reply({ error: error.message }, 422);
    return reply({ error: "No se pudo importar el lote. Reintenta más tarde." }, 503);
  }
}
