import { NextResponse, type NextRequest } from "next/server";
import { normalizeScreenCode, SCREEN_DEVICE_API } from "@/features/screen/model";
import { getScreenManifest, redeemScreenCode } from "@/features/screen/service";

export const dynamic = "force-dynamic";
const deviceCookie = "pickyalo-screen-device";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(deviceCookie)?.value;
  try {
    const manifest = token ? await getScreenManifest(token) : null;
    return manifest ? reply({ state: "ready", manifest }) : reply({ state: "unpaired" });
  } catch {
    return reply({ error: "Pantalla temporalmente no disponible." }, 503);
  }
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host") || request.nextUrl.host;
  if (request.headers.get("origin") !== `${request.nextUrl.protocol}//${host}`) {
    return reply({ error: "Abre Pickya Screen en este navegador para vincularlo." }, 403);
  }
  const body = await request.json().catch(() => null);
  const code = normalizeScreenCode(body?.code);
  if (!code) return reply({ error: "Introduce el código de 12 caracteres." }, 400);

  try {
    const token = await redeemScreenCode(code);
    if (!token) return reply({ error: "El código no está activo. Genera uno nuevo desde el panel." }, 422);
    const response = reply({ state: "paired" });
    response.cookies.set(deviceCookie, token, {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "strict",
      path: SCREEN_DEVICE_API,
      maxAge: 60 * 60 * 24 * 365,
    });
    return response;
  } catch {
    return reply({ error: "No se ha podido vincular la pantalla. Inténtalo de nuevo." }, 503);
  }
}
