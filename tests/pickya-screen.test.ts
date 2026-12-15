import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/auth/services/auth-service", () => ({
  getCurrentProfile: vi.fn(), getOwnedVenuesForCurrentUser: vi.fn()
}));
vi.mock("@/features/screen/service", () => ({
  newScreenCode: vi.fn(() => ({ code: "ABCD2345WXYZ", hash: "synthetic-hash" })),
  screenCommand: vi.fn(),
  redeemScreenCode: vi.fn(),
  getScreenManifest: vi.fn(),
}));

import { GET, POST } from "@/app/api/screen/device/route";
import { updateScreen } from "@/features/screen/actions";
import { getCurrentProfile, getOwnedVenuesForCurrentUser } from "@/features/auth/services/auth-service";
import { getScreenManifest, redeemScreenCode, screenCommand } from "@/features/screen/service";
import {
  encodeScreenCode, normalizeScreenCode, parseScreenSettings, visibleScreenSlides, screenLayout,
  type ScreenManifest,
} from "@/features/screen/model";
import { defaultAppearance, parseScreenAppearance, screenPairingUrl } from "@/features/screen/appearance";
import { canTrackAnalytics } from "@/lib/analytics/analytics-privacy";
import { publicLabel } from "@/features/pricing/public-label";

const venue = "00000000-0000-4000-8000-000000000001";
const actor = "00000000-0000-4000-8000-000000000002";
const origin = "https://screen.pickyalo.test";
const manifest: ScreenManifest = {
  state: "playing", placement: "venue", serverTime: "2026-12-09T15:00:00.000Z",
  slides: [{ id: "photo:cover", kind: "photo", title: "Foto", brand: null, imageUrl: "/images/photo.png",
    seconds: 5, endsAt: "2026-12-09T15:05:00.000Z" }],
};
const settings = { playlist: [{ sourceId: "photo:cover", seconds: 5 }], startsAt: null, endsAt: null, revision: 1 };

describe("Commercial displays", () => {
  it("validates the preview preferences before restoring them", () => {
    expect(parseScreenAppearance(defaultAppearance)).toEqual(defaultAppearance);
    expect(parseScreenAppearance({...defaultAppearance, orientation: "portrait", waitingStyle: "gastronomic"}))
      .toMatchObject({orientation:"portrait", waitingStyle:"gastronomic"});
    expect(parseScreenAppearance({...defaultAppearance, waitingStyle:"custom"})).toBeNull();
  });
  it("preserves the address and port used by the television", () => {
    expect(screenPairingUrl("http://192.168.1.24:3000")).toBe("http://192.168.1.24:3000/screen");
    expect(screenPairingUrl("https://pickyalo.test/anything")).toBe("https://pickyalo.test/screen");
    expect(screenPairingUrl("file:///screen")).toBeNull();
  });
  it("only groups products in the visible playlist, with the current one first", () => {
    const photo = manifest.slides[0];
    const promo = { ...photo, id: "promotion:1", kind: "promotion" as const };
    const products = [1, 2, 3, 4, 5].map(n => ({ ...photo, kind: "product" as const, id: "product:" + n }));
    const list = [photo, products[0], promo, ...products.slice(1)];
    expect(screenLayout(list, promo)).toEqual({ layout: "promotion", products: [] });
    expect(screenLayout(list, photo)).toEqual({ layout: "photo", products: [] });
    expect(screenLayout(list, products[0])).toEqual({ layout: "hero", products: [products[0]] });
    expect(screenLayout(list, products[1])).toEqual({ layout: "menu", products: products.slice(1) });
    expect(screenLayout(list, products[2])).toEqual({ layout: "showcase", products: products.slice(2) });
    expect(screenLayout(list, products[4]).products).toEqual([products[4], ...products.slice(0, 3)]);
  });

  it("does not publish hidden amounts or replace unknown prices with a numeric price", () => {
    const fixed = { price_display_mode: "fixed" as const, price_amount: 1295, currency: "EUR", price_display_text: null };
    expect(publicLabel(fixed, false)).toBeNull();
    expect(publicLabel({ ...fixed, price_display_mode: "hidden", price_display_text: "private" }, true)).toBeNull();
    expect(publicLabel({ ...fixed, price_display_mode: "variable" }, true)).toBeNull();
    expect(publicLabel({ ...fixed, price_display_mode: "variable", price_display_text: "Según peso" }, true)).toBe("Según peso");
    expect(publicLabel(fixed, true)).toMatch(/^12,95\s€/);
    expect(publicLabel({ ...fixed, price_display_mode: "from" }, true)).toMatch(/^Desde 12,95/);
  });
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getCurrentProfile).mockResolvedValue(null);
});

describe("Screen settings and playback", () => {
  it("normalizes the grouped code and rejects characters outside the code alphabet", () => {
    expect(encodeScreenCode(new Uint8Array(12))).toBe("AAAAAAAAAAAA");
    expect(normalizeScreenCode("abcd-2345-wxyz")).toBe("ABCD2345WXYZ");
    expect(normalizeScreenCode("ABCD-2345-OXYZ")).toBeNull();
  });

  it("preserves order and durations and rejects duplicates and invalid schedules", () => {
    expect(parseScreenSettings(settings)).toEqual(settings);
    expect(parseScreenSettings({ ...settings, playlist: [...settings.playlist, ...settings.playlist] })).toBeNull();
    expect(parseScreenSettings({ ...settings, playlist: [{ sourceId: "photo:cover", seconds: 0 }] })).toBeNull();
    expect(parseScreenSettings({ ...settings, startsAt: "2026-09-10T12:00:00.000Z", endsAt: "2026-09-01T12:00:00.000Z" })).toBeNull();
    expect(parseScreenSettings({ ...settings, startsAt: "2026-02-31T12:00:00.000Z" })).toBeNull();
  });

  it("drops expired slides even before the next request and honors the remote pause", () => {
    expect(visibleScreenSlides(manifest, Date.parse(manifest.serverTime))).toHaveLength(1);
    expect(visibleScreenSlides(manifest, Date.parse("2026-12-09T15:05:00.000Z"))).toEqual([]);
    expect(visibleScreenSlides({ ...manifest, state: "paused" }, Date.parse(manifest.serverTime))).toEqual([]);
  });

  it("excludes the player from public analytics", () => {
    expect(canTrackAnalytics({ pathname: "/screen", search: "" })).toBe(false);
  });
});

describe("Screen management and browser session", () => {
  it("passes the verified actor to the datastore and preserves a revision conflict", async () => {
    expect(await updateScreen(venue, "save", settings)).toMatchObject({ ok: false });
    expect(screenCommand).not.toHaveBeenCalled();
    vi.mocked(getCurrentProfile).mockResolvedValue({ id: actor, email: "fixture@example.test", fullName: null, role: "merchant" });
    vi.mocked(getOwnedVenuesForCurrentUser).mockResolvedValue([{id:venue,name:"Local",slug:"local",membershipRole:"editor"}]);
    expect(await updateScreen(venue, "pair")).toMatchObject({ ok: false });
    expect(screenCommand).not.toHaveBeenCalled();
    vi.mocked(getOwnedVenuesForCurrentUser).mockResolvedValue([{id:venue,name:"Local",slug:"local",membershipRole:"owner"}]);
    vi.mocked(screenCommand).mockResolvedValue({ error: "conflict" });
    expect(await updateScreen(venue, "save", settings)).toMatchObject({ ok: false, message: expect.stringContaining("otra sesión") });
    expect(screenCommand).toHaveBeenCalledWith(actor, venue, "save", settings);
  });

  it("sets a scoped HttpOnly device cookie and never returns its credential in JSON", async () => {
    vi.mocked(redeemScreenCode).mockResolvedValue("synthetic-token");
    const request = new NextRequest(`${origin}/api/screen/device`, {
      method: "POST", headers: { origin }, body: JSON.stringify({ code: "ABCD-2345-WXYZ" }),
    });
    const response = await POST(request);
    expect(redeemScreenCode).toHaveBeenCalledWith("ABCD2345WXYZ");
    expect(await response.json()).toEqual({ state: "paired" });
    expect(response.headers.get("set-cookie")).toMatch(/Path=\/api\/screen\/device;.*Secure; HttpOnly; SameSite=strict/i);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("rejects cross-origin pairing and invalid codes before contacting the datastore", async () => {
    const request = (requestOrigin: string, code: string) => new NextRequest(`${origin}/api/screen/device`, {
      method: "POST", headers: { origin: requestOrigin }, body: JSON.stringify({ code }),
    });
    expect((await POST(request("https://elsewhere.test", "ABCD2345WXYZ"))).status).toBe(403);
    expect((await POST(request(origin, "wrong"))).status).toBe(400);
    expect(redeemScreenCode).not.toHaveBeenCalled();
  });

  it("only sends playback content to a recognized device and avoids caching", async () => {
    const request = (cookie?: string) => new NextRequest(`${origin}/api/screen/device`, {
      headers: cookie ? { cookie: `pickyalo-screen-device=${cookie}` } : {},
    });
    expect(await (await GET(request())).json()).toEqual({ state: "unpaired" });
    expect(getScreenManifest).not.toHaveBeenCalled();
    vi.mocked(getScreenManifest).mockResolvedValueOnce(null).mockResolvedValueOnce(manifest);
    expect(await (await GET(request("revoked"))).json()).toEqual({ state: "unpaired" });
    const response = await GET(request("active"));
    expect(await response.json()).toEqual({ state: "ready", manifest });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
