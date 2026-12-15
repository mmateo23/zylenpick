"use client";

export const openCookiePreferences = "pickyalo:open-cookie-preferences";

export function CookiePreferencesLink() {
  return <button type="button" className="min-h-11 text-current underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
    onClick={() => window.dispatchEvent(new Event(openCookiePreferences))}>
    Preferencias de cookies
  </button>;
}
