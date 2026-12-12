import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appleCardToken, matchesAppleCardToken } from "@/features/card/apple-wallet";
import { googleCardObject, googleSaveUrl, syncGoogleCard } from "@/features/card/google-wallet";
import { parseCardSettings, type PickyaCard } from "@/features/card/model";

const { lease } = vi.hoisted(() => ({ lease: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/card/service", () => ({ cardGoogleLease: lease }));

const card: PickyaCard = {
  id: "00000000-0000-4000-8000-000000000001", organization: "Comercio A", displayName: "Equipo",
  headline: "Atención profesional", phone: "+34 900 000 000", color: "#741314", active: true,
  destination: "https://example.test/comercio", revision: "1", updatedAt: "2026-12-09T18:00:00Z",
};
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const google = {
  issuer: "123", classId: "123.profesional", email: "fixture@example.test",
  origin: "https://wallet.example.test", key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
};

afterEach(() => {
  vi.unstubAllGlobals();
  lease.mockReset();
});

describe("Pickya Card", () => {
  it("only accepts HTTPS links and valid optional public contact", () => {
    expect(parseCardSettings({ ...card, phone: " " })?.phone).toBe("");
    expect(parseCardSettings({ ...card, phone: "....." })).toBeNull();
    expect(parseCardSettings({ ...card, destination: "https://user@example.test/" })).toBeNull();
    expect(parseCardSettings({ ...card, destination: "http://example.test/" })).toBeNull();
  });

  it("scopes the Apple update credential to one pass", () => {
    const apple = {
      origin: google.origin, passType: "pass.test.card", team: "LOCALTEAM1", wwdr: "", cert: "", key: "",
      authSecret: "secret-used-only-by-this-local-test", passphrase: undefined,
    };
    const header = "ApplePass " + appleCardToken(card.id, apple);
    expect(matchesAppleCardToken(card.id, header, apple)).toBe(true);
    expect(matchesAppleCardToken("00000000-0000-4000-8000-000000000002", header, apple)).toBe(false);
    expect(matchesAppleCardToken(card.id, header.replace("ApplePass", "Bearer"), apple)).toBe(false);
  });

  it("signs a stable Google object reference without contact data and removes contact on deactivation", () => {
    const url = new URL(googleSaveUrl(card.id, google));
    const [header, claims, signature] = url.pathname.split("/").at(-1)!.split(".");
    expect(url.origin).toBe("https://pay.google.com");
    expect(verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    const payload = JSON.parse(Buffer.from(claims, "base64url").toString("utf8"));
    expect(payload).toMatchObject({
      aud: "google", typ: "savetowallet", origins: ["wallet.example.test"],
      payload: { genericObjects: [{ id: googleCardObject(card, google).id, classId: google.classId }] },
    });
    expect(JSON.stringify(payload)).not.toContain(card.phone);
    expect(googleCardObject({ ...card, active: false }, google)).toMatchObject({
      id: googleCardObject(card, google).id, state: "INACTIVE", textModulesData: [], linksModuleData: { uris: [] }, barcode: null,
    });
  });

  it("recovers from concurrent Google object creation and records the synchronized revision", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "fixture" }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(Response.json({}));
    vi.stubGlobal("fetch", fetch);
    lease.mockResolvedValueOnce({ state: "claimed", card }).mockResolvedValueOnce({ state: "synced" });

    await expect(syncGoogleCard(card.id, google)).resolves.toBe(true);
    expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual(["POST", "PATCH", "POST", "PATCH"]);
    expect(lease).toHaveBeenLastCalledWith(card.id, expect.any(String), "finish", card.revision);
  });

  it("releases the Google lease after a failed provider call so it can be retried", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    lease.mockResolvedValueOnce({ state: "claimed", card }).mockResolvedValueOnce({ state: "released" });
    await expect(syncGoogleCard(card.id, google)).rejects.toThrow("credenciales");
    expect(lease).toHaveBeenLastCalledWith(card.id, lease.mock.calls[0][1], "release");
  });
});
