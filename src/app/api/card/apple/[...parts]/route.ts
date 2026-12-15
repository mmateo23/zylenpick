import { appleCardConfig, cardAvailability } from "@/features/card/config";
import { appleCardResponse, makeAppleCard, matchesAppleCardToken } from "@/features/card/apple-wallet";
import { CARD_ID, CARD_REVISION } from "@/features/card/model";
import { appleCardUpdates, appleRegistration, readCard } from "@/features/card/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const devicePattern = /^[A-Za-z0-9._~-]{8,256}$/;
const headers = { "Cache-Control": "private, no-store" };
const status = (code: number) => new Response(null, { status: code, headers });

type RouteContext = { params: Promise<{ parts: string[] }> };

async function handle(request: Request, context: RouteContext) {
  const params = await context.params;
  const config = cardAvailability().apple ? appleCardConfig() : null;
  if (!config) return status(404);
  const [version, section, deviceOrType, actionOrId, passType, serial] = params.parts;
  if (version !== "v1") return status(404);

  try {
    if (request.method === "POST" && section === "log" && params.parts.length === 2) {
      // Apple's diagnostic messages can contain device identifiers. Discard them.
      return status(200);
    }

    if (request.method === "GET" && section === "passes" && params.parts.length === 4) {
      if (deviceOrType !== config.passType || !CARD_ID.test(actionOrId)) return status(404);
      if (!matchesAppleCardToken(actionOrId, request.headers.get("authorization"), config)) return status(401);
      const card = await readCard(actionOrId);
      return card ? appleCardResponse(await makeAppleCard(card, config)) : status(404);
    }

    if (section !== "devices" || !devicePattern.test(deviceOrType) ||
        actionOrId !== "registrations" || passType !== config.passType) return status(404);

    if (request.method === "GET" && params.parts.length === 5) {
      const since = new URL(request.url).searchParams.get("passesUpdatedSince");
      if (since !== null && !CARD_REVISION.test(since)) return status(400);
      const updates = await appleCardUpdates(deviceOrType, since);
      return updates ? Response.json(updates, { headers }) : status(204);
    }
    if (params.parts.length !== 6 || !CARD_ID.test(serial)) return status(404);
    if (!matchesAppleCardToken(serial, request.headers.get("authorization"), config)) return status(401);

    if (request.method === "DELETE") {
      await appleRegistration("unregister", serial, deviceOrType);
      return status(200);
    }
    if (request.method === "POST") {
      const card = await readCard(serial);
      if (!card) return status(404);
      const body = await request.json().catch(() => null);
      const token = body?.pushToken;
      if (typeof token !== "string" || !/^[0-9a-f]{32,512}$/i.test(token)) return status(400);
      const result = await appleRegistration("register", serial, deviceOrType, token.toLowerCase()) as { created?: boolean } | null;
      return status(result?.created ? 201 : 200);
    }
    return status(404);
  } catch {
    return status(503);
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
