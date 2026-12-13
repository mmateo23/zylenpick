import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  venue: vi.fn(),
  products: vi.fn(),
  qr: vi.fn(),
  publicVenue: vi.fn(),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("notFound"); },
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
}));
vi.mock("@/features/admin/services/admin-auth", () => ({
  createAdminDataClient: () => ({ from: db.read }),
  createAdminMutationClient: () => ({ from: db.write }),
}));
vi.mock("@/features/admin/services/venues-admin-service", async (original) => ({
  ...await original<typeof import("@/features/admin/services/venues-admin-service")>(),
  getAdminCities: () => [],
  getAdminVenueById: db.venue,
  getAdminVenuePublicHref: () => null,
}));
vi.mock("@/features/admin/services/menu-items-admin-service", async (original) => ({
  ...await original<typeof import("@/features/admin/services/menu-items-admin-service")>(),
  requireAdminVenueContext: db.venue,
  getAdminMenuItemsByVenueId: db.products,
}));
vi.mock("@/features/admin/services/venue-qr-admin-service", () => ({
  getAdminVenueQrSettings: db.qr,
  updateVenueQrSettingsAction: vi.fn(),
  updateVenueQrPromotionAction: vi.fn(),
  updateVenueQrFavoritesCopyAction: vi.fn(),
  updateVenueQrStoryAction: vi.fn(),
}));
vi.mock("@/features/venues/services/venues-service", () => ({ getVenueDetailsBySlug: db.publicVenue }));
vi.mock("@/features/venues/services/venue-qr-service", () => ({ getVenueQrNearby: () => [], getVenueQrSponsor: () => null }));
vi.mock("@/lib/seo", () => ({ getSiteUrl: () => "https://site.test" }));
vi.mock("@/components/admin/admin-venue-form", () => ({ AdminVenueForm: () => null }));
vi.mock("@/components/admin/admin-opening-hours-table", () => ({ AdminOpeningHoursTable: () => null }));
vi.mock("@/components/admin/admin-venue-manage-link", () => ({ AdminVenueManageLink: () => null }));
vi.mock("@/components/admin/safe-delete-button", () => ({ SafeDeleteButton: () => null }));
vi.mock("@/components/admin/admin-list-toolbar", () => ({ AdminListToolbar: () => null }));
vi.mock("@/components/admin/admin-venue-qr-image-editor", () => ({ AdminVenueQrImageEditor: () => null }));
vi.mock("@/components/admin/admin-venue-qr-promotion-image", () => ({ AdminVenueQrPromotionImage: () => null }));
vi.mock("@/components/admin/admin-venue-qr-story-images", () => ({ AdminVenueQrStoryImages: () => null }));
vi.mock("@/components/venues/venue-qr-week", () => ({ VenueQrWeek: () => null }));
vi.mock("@/components/venues/venue-qr-analytics", () => ({ VenueQrAnalytics: () => null, QrTrackedLink: "a" }));
vi.mock("@/components/venues/venue-qr-interactions", () => ({
  VenueQrInteractionProvider: ({ children }: { children: ReactNode }) => children,
  QrTrackedActionLink: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
  QrVenueStoryTrigger: () => null,
  QrProductTrigger: () => null,
  QrPromoTrigger: () => null,
}));

import Details from "@/app/panel/(admin)/locales/[venueId]/page";
import Products from "@/app/panel/(admin)/locales/[venueId]/platos/page";
import AdminQr from "@/app/panel/(admin)/locales/[venueId]/qr/page";
import PublicQr from "@/app/q/[venueSlug]/page";
import { AdminVenueForm } from "@/components/admin/admin-venue-form";
import { AdminOpeningHoursTable } from "@/components/admin/admin-opening-hours-table";
import { AdminStatusBadge } from "@/components/admin/admin-status-badge";
import { normalizeOpeningHours } from "@/features/venues/opening-hours";
import { revalidatePath } from "next/cache";

type Props = { href?: string; children?: unknown; initialValue?: ReturnType<typeof normalizeOpeningHours>; action?: (data: FormData) => Promise<void> };

function elements(node: unknown): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  return isValidElement<Props>(node) ? [node, ...elements(node.props.children)] : [];
}

it("follows the commerce panel into the QR and keeps writes scoped to the selected venue", async () => {
  const venues = [
    { id: "local-a", slug: "slug-a", name: "Local A", openingHours: normalizeOpeningHours(null) },
    { id: "local-b", slug: "slug-b", name: "Local B", openingHours: normalizeOpeningHours(null) },
  ];
  const [venue, other] = venues;
  const city = { slug: "city-test", name: "Ciudad de prueba" };
  const item = { id: "item-b", name: "Producto B", isAvailable: true, captureStatus: "complete", priceAmount: 12, currency: "EUR" };
  let allowProductWrite = false;
  db.venue.mockImplementation((id) => venues.find((row) => row.id === id));
  db.products.mockImplementation((id) => ({ items: id === other.id ? [item] : [], total: 1, page: 1, pageSize: 20 }));
  db.read.mockImplementation((table) => ({
    select: () => ({ eq: (_column: string, id: string) => ({
      maybeSingle: async () => ({
        data: table === "cities" ? city : { slug: venues.find((row) => row.id === id)?.slug, cities: city },
        error: null,
      }),
    }) }),
  }));
  db.write.mockImplementation((table) => ({
    select: () => ({ eq: () => ({ neq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
    update: (values: Record<string, unknown>) => ({
      eq: (column: string, id: string) => {
        if (table === "menu_items") {
          expect(column).toBe("venue_id");
          return { eq: (itemColumn: string, itemId: string) => ({ select: () => ({ maybeSingle: async () => {
            if (!allowProductWrite || id !== other.id || itemColumn !== "id" || itemId !== item.id) return { data: null, error: null };
            item.isAvailable = Boolean(values.is_available);
            return { data: { id: itemId }, error: null };
          } }) }) };
        }
        expect(column).toBe("id");
        const target = venues.find((row) => row.id === id)!;
        const { opening_hours, ...details } = values;
        const result = { data: { id }, error: null };
        Object.assign(target, details);
        if (opening_hours) target.openingHours = normalizeOpeningHours(opening_hours);
        return { ...result, select: () => ({ single: async () => result }) };
      },
    }),
  }));
  db.qr.mockImplementation((id) => ({
    venueId: id, venueSlug: venues.find((row) => row.id === id)?.slug,
    qrEnabled: true, menuItems: [], featuredItems: [], promotion: {}, qrFavorites: {},
  }));
  db.publicVenue.mockImplementation((slug) => {
    const row = venues.find((entry) => entry.slug === slug);
    return row && { ...row, city, qrEnabled: true, menuItems: [] };
  });

  const params = Promise.resolve({ venueId: other.id });
  const base = `/panel/locales/${other.id}`;
  const details = elements(await Details({ params }));
  const href = (path: string) => details.find((node) => node.props.href === path)?.props.href;
  const staleDetails = new FormData();
  for (const [key, value] of Object.entries({ name: "Local B editado", slug: other.slug, cityId: "city-id", address: "Calle de prueba", phone: "000000000" })) {
    staleDetails.set(key, value);
  }
  staleDetails.set("openingHours.mon.firstOpen", "08:00");
  const hoursUrl = new URL(href(`${base}?vista=horarios`)!, "https://site.test");
  const hours = elements(await Details({ params, searchParams: Promise.resolve({ vista: hoursUrl.searchParams.get("vista")! }) }));
  const schedule = new FormData();
  schedule.set("openingHours.mon.isOpen", "on");
  schedule.set("openingHours.mon.firstOpen", "16:00");
  schedule.set("openingHours.mon.firstClose", "20:00");
  await expect(hours.find((node) => node.type === "form")!.props.action!(schedule)).rejects.toThrow("guardado=1");
  await expect(details.find((node) => node.type === AdminVenueForm)!.props.action!(staleDetails)).rejects.toThrow("redirect:/panel/locales");
  const refreshedHours = elements(await Details({ params, searchParams: Promise.resolve({ vista: "horarios" }) }));
  expect(refreshedHours.find((node) => node.type === AdminOpeningHoursTable)?.props.initialValue?.mon.firstOpen).toBe("16:00");
  expect(other.name).toBe("Local B editado");
  expect(venue.openingHours.mon.isOpen).toBe(false);

  const productsPath = `${base}/platos`;
  expect(href(productsPath)).toBe(productsPath);
  const list = await Products({ params });
  const toggle = elements(list).find((node) => node.type === "form")!.props.action!;
  const productStatuses = async () => elements(await Products({ params }))
    .filter((node) => node.type === AdminStatusBadge).map((node) => node.props.children);
  vi.mocked(revalidatePath).mockClear();
  await expect(toggle(new FormData())).rejects.toThrow("No se ha podido cambiar");
  expect(revalidatePath).not.toHaveBeenCalled();
  expect(await productStatuses()).toContain("Disponible");
  allowProductWrite = true;
  await expect(toggle(new FormData())).rejects.toThrow(`redirect:${productsPath}`);
  expect(await productStatuses()).toContain("Pausado");

  expect(href(`${base}/qr`)).toBe(`${base}/qr`);
  const qr = elements(await AdminQr({ params }));
  const qrHref = qr.find((node) => node.props.href?.startsWith("/q/"))?.props.href;
  expect(qrHref).toBe("/q/slug-b");
  const html = renderToStaticMarkup(await PublicQr({ params: Promise.resolve({ venueSlug: qrHref!.split("/").pop()! }) }));
  expect(html).toContain('href="/zonas/city-test/venues/slug-b"');
  expect(html).not.toContain("/venues/slug-a");
});
