import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ readFrom: vi.fn(), writeFrom: vi.fn() }));
vi.mock("@/features/admin/services/admin-auth", () => ({
  createAdminDataClient: () => ({ from: db.readFrom }),
  createAdminMutationClient: () => ({ from: db.writeFrom }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toggleMenuItemAvailabilityAction } from "@/features/admin/services/menu-items-admin-service";

const venueId = "venue-test";
const itemId = "item-test";

function mockUpdate(returnedRow: { id: string } | null) {
  const result = Object.assign(Promise.resolve({ error: null }), {
    select: vi.fn(() => ({ maybeSingle: async () => ({ data: returnedRow, error: null }) })),
  });
  const filters = { eq: vi.fn() };
  filters.eq.mockReturnValueOnce(filters).mockReturnValueOnce(result);
  const update = vi.fn(() => filters);
  db.writeFrom.mockReturnValue({ update });
  return { update, filters };
}

describe("admin product availability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.readFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { slug: "local-test", cities: { slug: "city-test" } },
            error: null,
          }),
        }),
      }),
    });
  });

  it("rejects a stale action when no product was updated", async () => {
    mockUpdate(null);

    await expect(toggleMenuItemAvailabilityAction(venueId, itemId, false))
      .rejects.toThrow("No se ha podido cambiar la disponibilidad del producto.");
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([false, true])("writes is_available=%s and revalidates the public venue", async (available) => {
    const { update, filters } = mockUpdate({ id: itemId });

    await toggleMenuItemAvailabilityAction(venueId, itemId, available);

    expect(db.writeFrom).toHaveBeenCalledWith("menu_items");
    expect(update).toHaveBeenCalledWith({ is_available: available });
    expect(filters.eq).toHaveBeenCalledWith("venue_id", venueId);
    expect(filters.eq).toHaveBeenCalledWith("id", itemId);
    expect(revalidatePath).toHaveBeenCalledWith("/zonas/city-test/venues/local-test");
    expect(redirect).toHaveBeenCalledWith(`/panel/locales/${venueId}/platos`);
  });
});
