import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ importEvents: vi.fn(), refresh: vi.fn() }));
vi.mock("../src/features/events/agenda-admin", () => ({ importScoutEvents: mocks.importEvents }));
vi.mock("../src/features/events/agenda-cache", () => ({ refreshPublicAgenda: mocks.refresh }));

import { POST } from "../src/app/api/scout/agenda/route";
import { MAX_SCOUT_BYTES, parseScoutBatch } from "../src/features/events/scout-import";

const secret = "local-testing-only-scout-agenda-secret";
const record = {
  event_id: "evento-escuela", name: "Concierto de la Escuela", description: "Recital de invierno.",
  date_start: "2026-12-19", date_end: null, time_start: "18:30", time_end: null,
  location: { name: "Teatro", address: null, municipality: "Talavera de la Reina" },
  organizer: null, category: "musica", status: "single_source", notes: null,
  sources: [{ url: "https://example.test/agenda", publisher: "Escuela", accessed: "2026-12-15" }],
  contradictions: [],
};
const batch = (events: unknown[] = [record]) => ({
  municipality: "Talavera de la Reina", generated_at: "2026-12-15T20:45:00+01:00",
  window: { from: "2026-12-15", to: "2027-02-13" }, events,
});
const parse = (events: unknown[]) => parseScoutBatch(JSON.stringify(batch(events)));
const request = (body: string, token?: string, type = "application/json") => new Request("http://localhost/api/scout/agenda", {
  method: "POST", body, headers: { "content-type": type, ...(token ? { authorization: `Bearer ${token}` } : {}) },
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("Scout batch validation", () => {
  it("preserves the archived duplicate separately from a cancellation", () => {
    const alias = { ...record, event_id: "recital-alias", status: "cancelled" };
    const cancelled = { ...record, event_id: "recital-cancelado", status: "cancelled" };
    const audited = {
      ...batch([alias, cancelled]),
      audit: { audited_at: "2026-12-15T21:10:00+01:00", change_log: [{ action: "merged_duplicate", event_id: alias.event_id }] },
    };
    const [duplicate, cancellation] = parseScoutBatch(JSON.stringify(audited)).rows;
    expect(duplicate.record.archive_reason).toBe("duplicate");
    expect(duplicate.identity).toBeNull();
    expect(cancellation.record.archive_reason).toBeUndefined();
    expect(() => parseScoutBatch(JSON.stringify({ ...audited, events: [{ ...alias, status: "verified" }] }))).toThrow(/status/);
  });

  it("preserves status, sources, and nullable fields", () => {
    const result = parse([record, { ...record, event_id: "sin-fecha", date_start: null }]);
    expect(result.citySlug).toBe("talavera-de-la-reina");
    expect(result.rows[0].record).toEqual(record);
    expect(result.rows[1].identity).toBeNull();
  });

  it("identifies an alias without opening a new review for changes in access dates", () => {
    const alias = { ...record, event_id: "nuevo-identificador", sources: [{ ...record.sources[0], accessed: "2026-12-16" }] };
    const [original, renamed] = parse([record, alias]).rows;
    expect(renamed.identity).toEqual(original.identity);
    expect(renamed.fingerprint).toEqual(original.fingerprint);
    const laterShow = parse([{ ...alias, time_start: "20:30" }]).rows[0];
    expect(laterShow.identity).not.toEqual(original.identity);
  });

  it.each([
    [{ date_start: "2026-02-30" }], [{ date_end: "2026-12-17" }], [{ time_start: "24:00" }],
    [{ status: "published" }], [{ sources: [] }],
    [{ location: { ...record.location, municipality: "Toledo" } }],
    [{ sources: [{ ...record.sources[0], url: "javascript:alert(1)" }] }],
    [{ sources: [{ ...record.sources[0], url: "https://user:pass@example.test" }] }],
  ])("rejects incompatible input %j", (change) => {
    expect(() => parse([{ ...record, ...change }])).toThrow();
  });

  it("rejects duplicate IDs in a batch", () => {
    expect(() => parse([record, record])).toThrow(/se repite/);
  });
});

describe("Hermes endpoint", () => {
  it("is disabled without a secure configured secret", async () => {
    vi.stubEnv("PICKYALO_SCOUT_AGENDA_TOKEN", "");
    expect((await POST(request("{}"))).status).toBe(503);
    expect(mocks.importEvents).not.toHaveBeenCalled();
  });

  it("rejects missing and invalid credentials before any import", async () => {
    vi.stubEnv("PICKYALO_SCOUT_AGENDA_TOKEN", secret);
    expect((await POST(request("{}"))).status).toBe(401);
    expect((await POST(request("{}", "wrong"))).status).toBe(401);
    expect(mocks.importEvents).not.toHaveBeenCalled();
  });

  it("bounds the streamed body and requires JSON", async () => {
    vi.stubEnv("PICKYALO_SCOUT_AGENDA_TOKEN", secret);
    expect((await POST(request("x".repeat(MAX_SCOUT_BYTES + 1), secret))).status).toBe(413);
    expect((await POST(request("{}", secret, "text/plain"))).status).toBe(415);
    expect(mocks.importEvents).not.toHaveBeenCalled();
  });

  it("returns incremental counts and invalidates withdrawn events", async () => {
    vi.stubEnv("PICKYALO_SCOUT_AGENDA_TOKEN", secret);
    const summary = { inserted: 0, updated: 1, unchanged: 0, stale: 0, withdrawn: 1 };
    mocks.importEvents.mockResolvedValueOnce(summary);
    const response = await POST(request("{}", secret));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(summary);
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});
