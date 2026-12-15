import { createHash } from "node:crypto";

export const MAX_SCOUT_BYTES = 512 * 1024;
export const SCOUT_STATUSES = ["verified", "single_source", "pending_review", "cancelled"] as const;
export type ScoutStatus = typeof SCOUT_STATUSES[number];
export type ScoutSource = { url: string; publisher: string; accessed: string };
export type ScoutContradiction = { field: string; values: string[]; resolution: string | null };
export type ScoutRecord = {
  event_id: string;
  name: string;
  description: string | null;
  date_start: string | null;
  date_end: string | null;
  time_start: string | null;
  time_end: string | null;
  location: { name: string | null; address: string | null; municipality: string };
  organizer: string | null;
  category: string;
  status: ScoutStatus;
  archive_reason?: "duplicate";
  sources: ScoutSource[];
  contradictions: ScoutContradiction[];
  notes: string | null;
};

export const scoutSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export class ScoutInputError extends Error {}

function fail(path: string): never {
  throw new ScoutInputError(`Campo inválido: ${path}.`);
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(path);
  return value as Record<string, unknown>;
}

function list(value: unknown, path: string, maximum: number, minimum = 0): unknown[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) fail(path);
  return value;
}

export function scoutText(value: unknown, path: string, maximum: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > maximum || value.includes("\0")) fail(path);
  return value.trim();
}

function optionalText(value: unknown, path: string, maximum: number) {
  return value == null ? null : scoutText(value, path, maximum);
}

export function scoutDate(value: unknown, path: string) {
  const date = scoutText(value, path, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!datePattern.test(date) || !Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) fail(path);
  return date;
}

export function scoutTime(value: unknown, path: string) {
  const time = scoutText(value, path, 5);
  if (!timePattern.test(time)) fail(path);
  return time;
}

function timestamp(value: unknown, path: string) {
  const date = scoutText(value, path, 35);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(date)) fail(path);
  scoutDate(date.slice(0, 10), path);
  scoutTime(date.slice(11, 16), path);
  const parsed = new Date(date);
  if (!Number.isFinite(parsed.valueOf())) fail(path);
  return parsed.toISOString();
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function httpsUrl(value: unknown, path: string) {
  const raw = scoutText(value, path, 2048);
  let url: URL;
  try { url = new URL(raw); } catch { return fail(path); }
  if (url.protocol !== "https:" || url.username || url.password) fail(path);
  return url.href;
}

function eventRecord(value: unknown, index: number, municipality: string): ScoutRecord {
  const path = `events[${index}]`;
  const row = object(value, path);
  const event_id = scoutText(row.event_id, `${path}.event_id`, 140);
  const category = scoutText(row.category, `${path}.category`, 80);
  if (!scoutSlugPattern.test(event_id) || !scoutSlugPattern.test(category)) fail(path);
  if (!SCOUT_STATUSES.some((status) => status === row.status)) fail(`${path}.status`);

  const location = object(row.location, `${path}.location`);
  const localMunicipality = scoutText(location.municipality, `${path}.location.municipality`, 160);
  if (normalize(localMunicipality) !== normalize(municipality)) fail(`${path}.location.municipality`);
  const start = row.date_start == null ? null : scoutDate(row.date_start, `${path}.date_start`);
  const end = row.date_end == null ? null : scoutDate(row.date_end, `${path}.date_end`);
  if (end && (!start || end < start)) fail(`${path}.date_end`);

  return {
    event_id,
    name: scoutText(row.name, `${path}.name`, 220),
    description: optionalText(row.description, `${path}.description`, 6000),
    date_start: start,
    date_end: end,
    time_start: row.time_start == null ? null : scoutTime(row.time_start, `${path}.time_start`),
    time_end: row.time_end == null ? null : scoutTime(row.time_end, `${path}.time_end`),
    location: {
      name: optionalText(location.name, `${path}.location.name`, 240),
      address: optionalText(location.address, `${path}.location.address`, 350),
      municipality: localMunicipality,
    },
    organizer: optionalText(row.organizer, `${path}.organizer`, 320),
    category,
    status: row.status as ScoutStatus,
    sources: list(row.sources, `${path}.sources`, 20, 1).map((value, i) => {
      const key = `${path}.sources[${i}]`;
      const source = object(value, key);
      return {
        url: httpsUrl(source.url, `${key}.url`),
        publisher: scoutText(source.publisher, `${key}.publisher`, 220),
        accessed: scoutDate(source.accessed, `${key}.accessed`),
      };
    }),
    contradictions: list(row.contradictions, `${path}.contradictions`, 20).map((value, i) => {
      const key = `${path}.contradictions[${i}]`;
      const conflict = object(value, key);
      return {
        field: scoutText(conflict.field, `${key}.field`, 100),
        values: list(conflict.values, `${key}.values`, 20, 2).map((item) => scoutText(item, `${key}.values`, 1600)),
        resolution: optionalText(conflict.resolution, `${key}.resolution`, 2400),
      };
    }),
    notes: optionalText(row.notes, `${path}.notes`, 6000),
  };
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function parseScoutBatch(text: string) {
  let input: unknown;
  try { input = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new ScoutInputError("El archivo debe ser JSON válido."); }
  const batch = object(input, "lote");
  const municipality = scoutText(batch.municipality, "municipality", 160);
  const generatedAt = timestamp(batch.generated_at, "generated_at");
  const audit = batch.audit == null ? null : object(batch.audit, "audit");
  const revisionAt = audit ? timestamp(audit.audited_at, "audit.audited_at") : generatedAt;
  const duplicateIds = new Set(
    (audit?.change_log == null ? [] : list(audit.change_log, "audit.change_log", 1000))
      .map((entry, index) => object(entry, `audit.change_log[${index}]`))
      .filter((entry) => entry.action === "merged_duplicate")
      .map((entry) => scoutText(entry.event_id, "audit.change_log.event_id", 140)),
  );
  if (revisionAt < generatedAt) fail("audit.audited_at");
  const window = object(batch.window, "window");
  const from = scoutDate(window.from, "window.from");
  const to = scoutDate(window.to, "window.to");
  if (from > to) fail("window.to");

  const ids = new Set<string>();
  const rows = list(batch.events, "events", 200, 1).map((value, index) => {
    const record = eventRecord(value, index, municipality);
    if (ids.has(record.event_id)) throw new ScoutInputError(`El identificador ${record.event_id} se repite en el lote.`);
    ids.add(record.event_id);
    const sources = record.sources.map(({ url, publisher }) => ({ url, publisher }))
      .sort((a, b) => a.url.localeCompare(b.url) || a.publisher.localeCompare(b.publisher));
    // Keep distinct dated sessions separate. Without a date only the supplied ID can identify an event.
    const identity = record.status !== "cancelled" && record.date_start ? hash([
      normalize(record.name), record.date_start, record.time_start, normalize(record.location.name ?? ""),
    ]) : null;
    const fingerprint = hash({ ...record, event_id: null, sources });
    if (duplicateIds.has(record.event_id)) {
      if (record.status !== "cancelled") fail(`events[${index}].status`);
      record.archive_reason = "duplicate";
    }
    return { record, identity, fingerprint };
  });
  return { municipality, citySlug: normalize(municipality).replace(/ /g, "-"), generatedAt, revisionAt, window: { from, to }, rows };
}
