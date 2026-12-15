export function walletImagePath(value: string | null | undefined) {
  if (!value || value !== value.trim() || /[\\%?#\s]/.test(value)) return undefined;
  const local = value.startsWith("/") && !value.startsWith("//");
  try {
    const url = local ? new URL(value, "https://assets.invalid") : new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    if (/^\/(?:api|manage|panel(?:-comercio)?)(?:\/|$)/i.test(url.pathname) ||
        /\/storage\/v1\/(?:object|render\/image)\/(?:sign|authenticated)(?:\/|$)/i.test(url.pathname)) return undefined;
    return local ? url.pathname : url.href;
  } catch {
    return undefined;
  }
}
