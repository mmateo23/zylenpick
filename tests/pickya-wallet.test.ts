import { generateKeyPairSync, verify } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import BusinessWalletStudioPage from "@/app/panel-comercio/[venueId]/card/wallet/page";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { walletImagePath } from "@/features/wallet/assets";
import { walletFromCard } from "@/features/wallet/card";
import { walletDemoEnabled, walletDemos } from "@/features/wallet/demo";
import { walletPreview } from "@/features/wallet/model";
import { makeAppleWalletPass } from "@/features/wallet/providers/apple";
import { googleWalletObject, googleWalletSaveUrl } from "@/features/wallet/providers/google";
import { simulatedWalletProviders } from "@/features/wallet/providers/simulated";

vi.mock("server-only", () => ({}));

const panelMocks = vi.hoisted(() => ({ access: vi.fn(), panel: vi.fn() }));
vi.mock("@/features/venues/services/business", () => ({ businessAccess: panelMocks.access }));
vi.mock("@/features/card/service", () => ({
  CardSetupRequired: class CardSetupRequired extends Error {},
  getCardPanel: panelMocks.panel,
}));

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const config = {
  origin: "https://wallet.example.test", issuer: "123", classId: "123.local",
  email: "fixture@example.test", key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
};

describe("Pickya Wallet", () => {
  it("refuses to load card data for a user without membership", async () => {
    panelMocks.access.mockResolvedValueOnce({ state: "denied" });
    const output = renderToStaticMarkup(await BusinessWalletStudioPage({ params: Promise.resolve({ venueId: walletDemos[1].id }) }));
    expect(output).toContain("Permisos insuficientes");
    expect(panelMocks.panel).not.toHaveBeenCalled();
  });

  it("loads the saved pass only for the selected, authorized business", async () => {
    const venue = { id: walletDemos[1].id, name: "Comercio" };
    panelMocks.access.mockResolvedValueOnce({ state: "ready", venue, actor: walletDemos[0].id });
    panelMocks.panel.mockResolvedValueOnce({ card: {
      id: venue.id, organization: venue.name, displayName: "Card de ensayo", headline: "Selección",
      active: true, revision: "100", color: "#741314", walletLogo: "/images/logo.png",
    } });
    const output = renderToStaticMarkup(await BusinessWalletStudioPage({ params: Promise.resolve({ venueId: venue.id }) }));
    expect(panelMocks.access).toHaveBeenLastCalledWith(venue.id);
    expect(panelMocks.panel).toHaveBeenLastCalledWith(walletDemos[0].id, venue.id);
    expect(output).toContain("Card de ensayo");
    expect(output).toContain("Demostración");
    expect(output).toContain("Simular emisión");
  });

  it("only exposes the local demo in development with explicit activation", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PICKYA_WALLET_DEMO", "true");
    try {
      expect(walletDemoEnabled()).toBe(false);
      vi.stubEnv("NODE_ENV", "development");
      expect(walletDemoEnabled()).toBe(true);
      vi.stubEnv("PICKYA_WALLET_DEMO", "false");
      expect(walletDemoEnabled()).toBe(false);
    } finally { vi.unstubAllEnvs(); }
  });

  it("simulates both products and platforms without fetch or credentials", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    try {
      for (const pass of walletDemos) {
        for (const provider of Object.values(simulatedWalletProviders)) {
          expect(provider.issue(pass)).toMatchObject({ mode: "simulation", operation: "issue", revision: "1" });
          expect(provider.update({ ...pass, headline: "Selección de hoy", revision: "2" }))
            .toMatchObject({ operation: "update", pass: pass.id, revision: "2", preview: { headline: "Selección de hoy" } });
        }
      }
      expect(fetch).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it("projects Apple fields and Google imagery, and clears content on deactivation", () => {
    const pass = walletDemos[1];
    expect(walletPreview(pass, "apple")).toMatchObject({ logo: "/wallet/apple/logo@2x.png", image: undefined });
    expect(walletPreview(pass, "google")).toMatchObject({ image: pass.image, logo: pass.logo });
    const disabled = { ...pass, active: false, phone: "+34 999 999 999" };
    expect(() => simulatedWalletProviders.apple.issue(disabled)).toThrow();
    expect(simulatedWalletProviders.apple.update(disabled).preview).toMatchObject({ qr: null, detail: [] });
    expect(googleWalletObject(disabled, config)).toMatchObject({ state: "INACTIVE", barcode: null, heroImage: null, textModulesData: [] });
  });

  it("keeps the existing Card URL and accepts only public HTTPS or same-origin asset paths", () => {
    const pass = walletFromCard({
      id: "00000000-0000-4000-8000-000000000001", revision: "1", organization: "Comercio", displayName: "Comercio",
      color: "#741314", updatedAt: "", active: true, phone: "", headline: "", destination: "https://example.test/",
      walletLogo: "https://media.example.test/logo.png", walletImage: "/images/fachada.png",
    });
    expect(pass).toMatchObject({ product: "card", destination: "/card/00000000-0000-4000-8000-000000000001",
      logo: "https://media.example.test/logo.png", image: "/images/fachada.png" });
    for (const invalid of ["//example.test/a", "http://example.test/logo", "https://u:p@example.test/logo", "data:image/svg+xml,test",
      "/manage/private-token", "https://media.example.test/storage/v1/object/sign/bucket/a.png?token=example"]) {
      expect(walletImagePath(invalid)).toBeUndefined();
    }
  });

  it("builds a Google city object and signs a stable reference with a test RSA key", () => {
    const city = walletDemos[0];
    const object = googleWalletObject(city, config);
    expect(object.linksModuleData.uris[0]).toMatchObject({ description: "Explorar la ciudad",
      uri: config.origin + city.destination });
    const [header, claims, signature] = new URL(googleWalletSaveUrl(city.id, config)).pathname.split("/").at(-1)!.split(".");
    expect(verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
      aud: "google", typ: "savetowallet", payload: { genericObjects: [{ id: object.id, classId: config.classId }] },
    });
  });

  const fixture = process.env.PICKYA_WALLET_TEST_CERT_DIR;
  it.runIf(Boolean(fixture))("generates signed PKPass archives for both products with a local test CA", async () => {
    const dir = fixture!;
    const [wwdr, cert, key] = await Promise.all(["root.pem", "signer.pem", "signer.key"]
      .map((file) => readFile(join(dir, file), "utf8")));
    for (const pass of walletDemos) {
      const buffer = await makeAppleWalletPass(pass, {
        origin: config.origin, passType: "pass.example.test", team: "LOCALTEAM1", wwdr, cert, key,
      });
      expect(buffer.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      await writeFile(join(dir, pass.product + ".pkpass"), buffer);
    }
  });

  it("refuses to create an unsigned PKPass with invalid credentials", async () => {
    await expect(makeAppleWalletPass(walletDemos[0], {
      origin: config.origin, passType: "pass.example.test", team: "LOCALTEAM1", wwdr: "", cert: "", key: "",
    })).rejects.toThrow();
  });
});
