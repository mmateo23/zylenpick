import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const single = vi.fn();
  const maybeSingle = vi.fn();
  const query: Record<string, ReturnType<typeof vi.fn>> = { single, maybeSingle };
  for (const name of ["from", "insert", "update", "eq", "neq", "select"]) query[name] = vi.fn(() => query);
  query.limit = vi.fn().mockResolvedValue({ data: [], error: null });
  return { query, authorize: vi.fn(() => query) };
});
vi.mock("@/features/admin/services/admin-auth", () => ({
  createAdminMutationClient: db.authorize,
  createAdminDataClient: db.authorize,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`); }) }));
import { createVenueAction, updateVenueAction, updateVenueOpeningHoursAction } from "@/features/admin/services/venues-admin-service";
import { getVenueOpeningStatus, normalizeOpeningHours } from "@/features/venues/opening-hours";

function form() {
  const data = new FormData();
  data.set("openingHours.mon.isOpen", "on");
  data.set("openingHours.mon.firstOpen", "10:00");
  data.set("openingHours.mon.firstClose", "22:00");
  data.set("name", "Must not overwrite venue identity");
  return data;
}

function venueForm() {
  const data = form();
  data.set("name", "Local de prueba");
  data.set("slug", "local-de-prueba");
  data.set("cityId", "city-one");
  data.set("address", "Dirección de prueba");
  data.set("phone", "000000000");
  return data;
}

describe("focused hours editing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.authorize.mockResolvedValue(db.query);
    db.query.single.mockResolvedValue({ data: { id: "venue-one" }, error: null });
    db.query.maybeSingle.mockResolvedValue({ data: { slug: "local", cities: { slug: "talavera" } }, error: null });
  });
  it("requires administrator authorization before touching data", async () => {
    db.authorize.mockRejectedValueOnce(new Error("Unauthorized"));
    await expect(updateVenueOpeningHoursAction("venue-one", form())).rejects.toThrow("Unauthorized");
    expect(db.query.update).not.toHaveBeenCalled();
  });
  it("updates only opening_hours on the selected venue", async () => {
    await expect(updateVenueOpeningHoursAction("venue-one", form())).rejects.toThrow("guardado=1");
    expect(db.query.eq).toHaveBeenCalledWith("id", "venue-one");
    const change = db.query.update.mock.calls[0][0];
    expect(Object.keys(change)).toEqual(["opening_hours"]);
    expect(change.opening_hours.mon.firstOpen).toBe("10:00");
  });
  it("rejects incomplete opening times without writing", async () => {
    const data = form(); data.delete("openingHours.mon.firstClose");
    await expect(updateVenueOpeningHoursAction("venue-one", data)).rejects.toThrow("Completa");
    expect(db.query.update).not.toHaveBeenCalled();
  });
  it("does not report success when no venue was updated", async () => {
    db.query.single.mockResolvedValueOnce({ data: null, error: null });
    await expect(updateVenueOpeningHoursAction("missing", form())).rejects.toThrow("No se ha podido");
  });
  it("preserves an hours edit when a stale venue details form is saved", async () => {
    const staleDetails = venueForm();
    const newHours = form();
    newHours.set("openingHours.mon.firstOpen", "16:00");
    newHours.set("openingHours.mon.firstClose", "20:00");

    await expect(updateVenueOpeningHoursAction("venue-one", newHours)).rejects.toThrow("guardado=1");
    await expect(updateVenueAction("venue-one", staleDetails)).rejects.toThrow("REDIRECT:/panel/locales");

    const hourChanges = db.query.update.mock.calls[0][0];
    const detailsChanges = db.query.update.mock.calls[1][0];
    expect(detailsChanges).toMatchObject({ name: "Local de prueba" });
    const savedRow = { ...hourChanges, ...detailsChanges };
    const hours = normalizeOpeningHours(savedRow.opening_hours);
    const mondayNoonInMadrid = new Date("2026-12-07T11:00:00Z");
    expect(hours.mon.firstOpen).toBe("16:00");
    expect(getVenueOpeningStatus(hours, null, mondayNoonInMadrid).isOpenNow).toBe(false);
  });
  it("still saves the submitted schedule when creating a venue", async () => {
    await expect(createVenueAction(venueForm())).rejects.toThrow("REDIRECT:/panel/locales");
    const insertedVenue = db.query.insert.mock.calls[0][0];
    expect(normalizeOpeningHours(insertedVenue.opening_hours).mon).toMatchObject({
      isOpen: true,
      firstOpen: "10:00",
      firstClose: "22:00",
    });
  });
});
