import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  showcase: vi.fn(),
  venues: vi.fn(),
}));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => ({
    from: () => {
      const query = {
        select: () => query, eq: () => query, not: () => query, order: () => query,
        limit: fixtures.showcase,
      };
      return query;
    },
  }),
}));
vi.mock("react", async (original) => ({ ...await original<typeof import("react")>(), cache: (fn: unknown) => fn }));
vi.mock("@/features/venues/services/venues-service", async (original) => ({
  ...await original<typeof import("@/features/venues/services/venues-service")>(),
  getVenuesByCitySlug: fixtures.venues,
}));
vi.mock("@/features/chips/services/site-chips-service", () => ({ getActiveSiteChips: () => [] }));
vi.mock("@/features/funnel/services/site-funnel-service", () => ({ getSiteFunnelSettings: () => ({ platos: {} }) }));
vi.mock("@/features/site-media/services/site-media-service", () => ({ getSiteMediaAssetMap: () => ({ dishes_hero: {} }) }));
vi.mock("@/features/explore/services/explore-service", () => ({ getPublishedExploreMapEntries: () => [] }));
vi.mock("@/features/design/services/site-design-service", () => ({ getSiteDesignConfig: () => ({ texts: {} }) }));
vi.mock("@/lib/seo", () => ({ getBaseMetadata: () => ({}) }));
vi.mock("@/features/discovery/discovery-content", () => ({
  discoverySources: () => [], resolveDiscoveryShots: () => [], venueHref: () => "/zonas/talavera-de-la-reina/venues/local-a",
}));
vi.mock("@/templates/service-showcase/service-showcase-dishes-template", () => ({
  ServiceShowcaseDishesTemplate: () => "Escaparate completo",
}));
import Page from "@/app/platos/page";

const transport = { status: 0, error: { code: "", message: "TypeError: fetch failed" } };
const render = async (modo = "locales") => renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ modo }) }));

beforeEach(() => {
  fixtures.showcase.mockResolvedValue({ data: [], error: null, status: 200 });
  fixtures.venues.mockResolvedValue([{ id: "a", slug: "local-a", name: "Local A" }]);
});

it("keeps a successful empty catalogue in the full explorer", async () => {
  expect(await render()).toContain("Escaparate completo");
});
it("shows available venues and a temporary warning after product transport failure", async () => {
  fixtures.showcase.mockResolvedValue(transport);
  const html = await render();
  expect(html).toContain("Local A");
  expect(html).toContain("temporalmente");
  expect(html).not.toContain("fetch failed");
});
it("propagates a venue failure even during a product outage", async () => {
  fixtures.showcase.mockResolvedValue(transport);
  fixtures.venues.mockRejectedValue(new Error("venue source failed"));
  await expect(render()).rejects.toThrow("venue source failed");
});
it("keeps the existing product-mode error", async () => {
  fixtures.showcase.mockResolvedValue(transport);
  await expect(render("productos")).rejects.toThrow("Unable to load home showcase");
});
it.each(["42501", "42703"])("propagates database error %s", async (code) => {
  fixtures.showcase.mockResolvedValue({ status: 403, error: { code, message: "database error" } });
  await expect(render()).rejects.toThrow("database error");
});
