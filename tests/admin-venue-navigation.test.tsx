import { isValidElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => {
  const venues = [
    { id: "local-a", name: "Local A", openingHours: {} },
    { id: "local-b", name: "Local B", openingHours: {} },
  ];
  return {
    getAdminCities: vi.fn(async () => []),
    getAdminVenueById: vi.fn(async (id: string) => venues.find((venue) => venue.id === id)),
    getAdminVenuePublicHref: vi.fn(async () => null),
    deleteVenueAction: vi.fn(),
    updateVenueAction: vi.fn(),
    updateVenueOpeningHoursAction: vi.fn(),
  };
});

vi.mock("@/features/admin/services/venues-admin-service", () => admin);
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("notFound"); } }));
vi.mock("@/components/admin/admin-opening-hours-table", () => ({ AdminOpeningHoursTable: () => null }));
vi.mock("@/components/admin/admin-venue-form", () => ({ AdminVenueForm: () => null }));
vi.mock("@/components/admin/admin-venue-manage-link", () => ({ AdminVenueManageLink: () => null }));
vi.mock("@/components/admin/safe-delete-button", () => ({ SafeDeleteButton: () => null }));

import Page from "@/app/panel/(admin)/locales/[venueId]/page";
import { AdminVenueForm } from "@/components/admin/admin-venue-form";

type NodeProps = {
  children?: unknown;
  href?: string;
  "aria-label"?: string;
  "aria-current"?: string;
  action?: (data: FormData) => void;
};

function elements(node: unknown): ReactElement<NodeProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  return isValidElement<NodeProps>(node) ? [node, ...elements(node.props.children)] : [];
}

beforeEach(() => {
  vi.clearAllMocks();
});

it.each(["local-a", "local-b"])("keeps all four tasks and both editors scoped to %s", async (venueId) => {
  const params = Promise.resolve({ venueId });
  const base = `/panel/locales/${venueId}`;
  const expectedLinks = [base, `${base}?vista=horarios`, `${base}/platos`, `${base}/qr`];
  const details = elements(await Page({ params }));
  const hours = elements(await Page({ params, searchParams: Promise.resolve({ vista: "horarios", guardado: "1" }) }));

  for (const [page, activeHref] of [[details, base], [hours, expectedLinks[1]]] as const) {
    const nav = page.filter((node) => node.type === "nav" && node.props["aria-label"] === "Tareas del local");
    expect(nav).toHaveLength(1);
    const links = elements(nav[0].props.children);
    expect(links.map((node) => [node.props.children, node.props.href])).toEqual(
      ["Ficha", "Horario", "Productos", "QR"].map((label, index) => [label, expectedLinks[index]]),
    );
    expect(links.filter((node) => node.props["aria-current"] === "page").map((node) => node.props.href)).toEqual([activeHref]);
    expect(page.filter((node) => node.type === "a" && expectedLinks.includes(node.props.href ?? ""))).toHaveLength(4);
  }

  const data = new FormData();
  details.find((node) => node.type === AdminVenueForm)?.props.action?.(data);
  hours.find((node) => node.type === "form")?.props.action?.(data);
  expect(admin.updateVenueAction).toHaveBeenCalledWith(venueId, data);
  expect(admin.updateVenueOpeningHoursAction).toHaveBeenCalledWith(venueId, data);
  expect(admin.getAdminVenueById.mock.calls).toEqual([[venueId], [venueId]]);
  expect(admin.getAdminVenuePublicHref).toHaveBeenCalledTimes(1);
  expect(admin.getAdminCities).toHaveBeenCalledTimes(1);
});
