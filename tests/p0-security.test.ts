import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  createAdmin: vi.fn(),
  insert: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: mocks.createAdmin,
}));
vi.mock("@/features/emailing/template", () => ({
  buildEmailingHtml: () => "<p>Mensaje de prueba</p>",
}));

import { POST as sendMail } from "@/app/api/emailing/send/route";
import { POST as join } from "@/app/api/join/route";
import { createAdminDataClient, getAdminSessionState } from "@/features/admin/services/admin-auth";
import { canTrackAnalytics, safeCampaignLabel, sanitizePostHogEvent } from "@/lib/analytics/analytics-privacy";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "synthetic");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic");
  vi.stubEnv("ADMIN_ALLOWED_EMAILS", "admin@pickyalo.test");
  vi.stubEnv("RESEND_API_KEY", "synthetic");
  vi.stubEnv("JOIN_REQUEST_TO_EMAIL", "recepcion@pickyalo.test");
  mocks.fetch.mockRejectedValue(new Error("No se permiten conexiones externas"));
  vi.stubGlobal("fetch", mocks.fetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function request(path: string, payload: object) {
  return new Request("http://localhost" + path, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

describe("autorización manual de correo y modo development", () => {
  const mail = () => request("/api/emailing/send", {
    to: "destino@pickyalo.test", subject: "Ensayo", document: {},
  });

  it("rechaza al visitante sin sesión antes de leer el cuerpo o llamar a Resend", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const invalidBody = new Request("http://localhost/api/emailing/send", { method: "POST", body: "{" });
    expect((await sendMail(invalidBody)).status).toBe(401);
    await expect(createAdminDataClient()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.createAdmin).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("rechaza a un usuario autenticado fuera de la lista", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: "cliente@pickyalo.test" } }, error: null });
    expect((await sendMail(mail())).status).toBe(403);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("rechaza la sesión si Auth devuelve un error", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: "admin@pickyalo.test" } }, error: new Error("Auth") });
    expect((await getAdminSessionState()).authorized).toBe(false);
    expect((await sendMail(mail())).status).toBe(401);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("permite el envío al administrador verificado con transporte simulado", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: "admin@pickyalo.test" } }, error: null });
    mocks.fetch.mockResolvedValue(new Response(null, { status: 201 }));
    expect((await sendMail(mail())).status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("consentimiento de captación", () => {
  const submit = (privacyAccepted: unknown) => join(request("/api/join", {
    venueName: "Comercio de prueba", contactName: "Persona de prueba",
    contactEmail: "comercio@pickyalo.test", serviceType: "contact", interest: "free_presence",
    privacyAccepted,
  }));

  it.each([undefined, null, false, "false", "true", 1, [], {}])(
    "rechaza consentimiento distinto de true: %j",
    async (value) => {
      expect(await (await submit(value)).json()).toEqual({
        message: "Debes aceptar la política de privacidad para enviar la solicitud.",
      });
      expect(mocks.createAdmin).not.toHaveBeenCalled();
      expect(mocks.fetch).not.toHaveBeenCalled();
    },
  );

  it("persiste true y simula la notificación", async () => {
    mocks.insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "synthetic" }, error: null }) }) });
    mocks.createAdmin.mockReturnValue({ from: () => ({ insert: mocks.insert }) });
    mocks.fetch.mockResolvedValue(new Response(null, { status: 201 }));
    expect((await submit(true)).status).toBe(201);
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ privacy_accepted: true }));
  });
});

describe("frontera de telemetría", () => {
  const publicPage = { origin: "http://localhost", pathname: "/platos", search: "?utm_campaign=piloto", hash: "" };
  const marker = "sintetico-privado";
  const event = {
    properties: {
      $current_url: "/entrada?next=" + marker, $referrer: "/manage/" + marker,
      $initialization_url: marker, token: marker, next: marker, pathname: "/manage/" + marker,
      $session_entry_referrer: marker, landing_path: "/manage/" + marker, utm_campaign: "piloto",
    },
    $set_once: { $initial_current_url: marker },
  };

  it.each([
    { pathname: "/entrada", search: "?next=%2Fmanage%2Fsintetico" },
    { pathname: "/%6danage/sintetico", search: "" },
    { pathname: "/panel-comercio", search: "" },
    { pathname: "/explora/ruta/punto", search: "?unlock=sintetico" },
    { pathname: "/platos", search: "", hash: "#access_token=sintetico" },
  ])("excluye %j aunque el consentimiento esté aceptado", (location) => {
    expect(canTrackAnalytics(location)).toBe(false);
    expect(sanitizePostHogEvent(event, { ...publicPage, ...location }, "accepted")).toBeNull();
  });

  it("omite URL original, referrer y propiedades privadas en pantalla pública", () => {
    expect(JSON.stringify(sanitizePostHogEvent(event, publicPage, "accepted"))).not.toContain(marker);
    expect(sanitizePostHogEvent(event, publicPage, "accepted")?.properties).toEqual({
      utm_campaign: "piloto", $current_url: "http://localhost/platos", $pathname: "/platos",
    });
    expect(safeCampaignLabel("/manage/" + marker)).toBeNull();
  });

  it.each([null, "rejected"])("descarta la captura con consentimiento %s", (consent) => {
    expect(sanitizePostHogEvent(event, publicPage, consent)).toBeNull();
  });
});
