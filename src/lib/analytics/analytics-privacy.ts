const privatePath = /^\/(?:entrada|manage|panel(?:-comercio)?|screen|card|wallet|cuenta|acceder|api|demo|_next|checkout)(?:\/|$)/i;
const sensitiveParameter = /^(?:next|unlock|.*token.*|.*password.*|.*secret.*|.*credential.*|code|key|authorization)$/i;

export function canTrackAnalytics(location: { pathname: string; search: string; hash?: string }) {
  try {
    const pathname = decodeURIComponent(location.pathname).replace(/\/+/g, "/");
    if (privatePath.test(pathname)) return false;
    let hasSensitiveParameter = false;
    new URLSearchParams(location.search).forEach((_, key) => {
      if (sensitiveParameter.test(key)) hasSensitiveParameter = true;
    });
    if (hasSensitiveParameter) return false;
    return !location.hash || /^#plato-[\w-]+$/.test(location.hash);
  } catch {
    return false;
  }
}

export function safeCampaignLabel(value: string | null) {
  const label = value?.trim();
  if (!label || !/^[a-z0-9À-ÿ _.-]{1,100}$/i.test(label)) return null;
  if (/^[a-f0-9-]{24,}$/i.test(label) || /[A-Za-z0-9_-]{32,}/.test(label)) return null;
  return label;
}

export function sanitizePostHogEvent<T extends { properties: Record<string, unknown> }>(
  event: T | null,
  location: { origin: string; pathname: string; search: string; hash?: string },
  consent: string | null,
): T | null {
  if (!event || consent !== "accepted" || !canTrackAnalytics(location)) return null;

  const properties = Object.fromEntries(
    Object.entries(event.properties).filter(([key, value]) =>
      !sensitiveParameter.test(key) &&
      !/(url|referr|pathname|landing_path|\$set|\$initial|session_entry)/i.test(key) &&
      (typeof value === "number" || typeof value === "boolean" ||
        (typeof value === "string" && !/(https?:\/\/|%2f|\/(?:manage|entrada|panel)(?:\/|\?)|\b[a-f0-9]{64}\b)/i.test(value))),
    ),
  );
  return {
    ...event,
    $set: undefined,
    $set_once: undefined,
    properties: {
      ...properties,
      $current_url: location.origin + location.pathname,
      $pathname: location.pathname,
    },
  };
}
