import { createRequire } from "node:module";
import type { Map as MapboxMap } from "mapbox-gl";
import { describe, expect, it, vi } from "vitest";
import { GET as issueCard } from "@/app/api/card/issue/[id]/[platform]/route";
import { applyCityLabelNames, officialCityLabel } from "@/components/venues-map/city-labels";
import { cityDisplayName, pilotCity } from "@/features/cities/identity";
import { isBusinessScheduleChange } from "@/features/venues/business-schedule";
import { isManageChange } from "@/features/manage/validation";

const cardDependencies = vi.hoisted(() => ({ read: vi.fn(), catalogue: vi.fn(), sign: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/card/config", () => ({
  cardAvailability: () => ({ apple: true, google: true }),
  appleCardConfig: () => ({}),
  googleCardConfig: () => ({}),
}));
vi.mock("@/features/card/apple-wallet", () => ({ makeAppleCard: cardDependencies.sign, appleCardResponse: () => new Response(null) }));
vi.mock("@/features/card/google-wallet", () => ({ googleSaveUrl: vi.fn(), syncGoogleCard: vi.fn() }));
vi.mock("@/features/card/service", () => ({ readCard: cardDependencies.read }));
vi.mock("@/features/venues/services/commerce-display", () => ({ businessCatalogue: cardDependencies.catalogue }));

const schedule = { kind: "schedule", day: "mon", value: {
  isOpen: true, firstOpen: "11:00", firstClose: "15:00", secondOpen: "19:00", secondClose: "01:00",
} };

describe("Pilot consolidation", () => {
  it("does not sign a Card for an unpublished establishment", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    cardDependencies.read.mockResolvedValueOnce({ id, active: true, venueId: id });
    cardDependencies.catalogue.mockResolvedValueOnce(null);
    const response = await issueCard(new Request("https://example.test/card"), { params: Promise.resolve({ id, platform: "apple" }) });
    expect(response.status).toBe(404);
    expect(cardDependencies.catalogue).toHaveBeenLastCalledWith(id, 1);
    expect(cardDependencies.sign).not.toHaveBeenCalled();
  });

  it("recognizes the pilot by stable slug and keeps other cities intact", () => {
    expect(cityDisplayName(pilotCity.slug, "Talavera")).toBe("Talavera de la Reina");
    expect(cityDisplayName("toledo", "Toledo")).toBe("Toledo");
  });

  it("changes only native settlement labels and preserves the original language expression", () => {
    const original = ["coalesce", ["get", "name_es"], ["get", "name"]];
    const place = { type: "symbol", id: "settlement-major-label", "source-layer": "place_label", layout: { "text-field": original } };
    const street = { ...place, id: "road-label", "source-layer": "road" };
    const changed = vi.fn((_id, _field, expression) => {
      place.layout["text-field"] = expression;
    });
    const map = { getStyle: () => ({ layers: [place, street] }), setLayoutProperty: changed } as unknown as MapboxMap;
    applyCityLabelNames(map);
    applyCityLabelNames(map);
    expect(changed).toHaveBeenCalledTimes(2);
    expect(changed.mock.calls[0][0]).toBe(place.id);
    expect(changed.mock.calls[1][2]).toEqual(changed.mock.calls[0][2]);
    expect(changed.mock.calls[0][2].slice(2)).toEqual([pilotCity.name, original]);
  });

  it("only replaces the settlement name in the Toledo pilot area", () => {
    const { expression } = createRequire(import.meta.url)("mapbox-gl/dist/style-spec/index.cjs");
    const result = expression.createExpression(officialCityLabel("Original"));
    expect(result.result).toBe("success");
    function label(lng: number, lat: number, name: string, placeClass = "settlement") {
      const z = 14;
      const scale = 2 ** z;
      const x = (lng + 180) / 360 * scale;
      const y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * scale;
      const canonical = { z, x: Math.floor(x), y: Math.floor(y) };
      return result.value.evaluate({ zoom: z }, {
        type: 1, properties: { name, class: placeClass },
        geometry: [[{ x: (x - canonical.x) * 8192, y: (y - canonical.y) * 8192 }]],
      }, null, canonical);
    }
    expect(label(-4.831088, 39.96037, "Talavera")).toBe(pilotCity.name);
    expect(label(1.34, 41.58, "Talavera")).toBe("Original"); // Lleida
    expect(label(124.84, 15.58, "Talavera")).toBe("Original");
    expect(label(-4.831088, 39.96037, "Talavera la Nueva")).toBe("Original");
    expect(label(-4.831088, 39.96037, "Talavera", "settlement_subdivision")).toBe("Original");
  });

  it("accepts split and overnight hours while preserving the private link's scope", () => {
    expect(isBusinessScheduleChange(schedule)).toBe(true);
    expect(isBusinessScheduleChange({ ...schedule, value: {
      ...schedule.value, firstOpen: "20:00", firstClose: "02:00", secondOpen: "", secondClose: "",
    } })).toBe(true);
    expect(isManageChange(schedule)).toBe(false);
  });

  it.each([
    { firstOpen: "24:00" }, { firstClose: "" }, { secondClose: "" },
    { secondOpen: "14:00" }, { firstClose: "11:00" },
  ])("rejects malformed or overlapping working hours %j", (value) => {
    expect(isBusinessScheduleChange({ ...schedule, value: { ...schedule.value, ...value } })).toBe(false);
  });
});
