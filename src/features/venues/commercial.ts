import type { OwnedVenue } from "@/features/auth/types";

export function canManage(venue: OwnedVenue) {
  return venue.membershipRole === "owner" || venue.membershipRole === "manager";
}

export function selectBusiness(venues: OwnedVenue[], id?: string) {
  const allowed = venues.filter(canManage);
  if (!venues.length) return { state: "empty" } as const;
  if (!allowed.length) return { state: "denied" } as const;
  if (id === undefined && allowed.length > 1) return { state: "choose", allowed } as const;
  const venue = id === undefined ? allowed[0] : allowed.find(v => v.id === id);
  if (!venue) return { state: "denied" } as const;
  return { state: "ready", venue, multiple: allowed.length > 1 } as const;
}

export function favoriteOrder(featured: boolean, monthly: boolean, home: boolean) {
  return featured ? 0 : monthly ? 1 : home ? 2 : 3;
}

export function qrDestination(site: string, slug: string) {
  if (!slug || /[/?#\\]/.test(slug) || /^\.{1,2}$/.test(slug)) return null;
  try {
    const base = new URL(site);
    if (base.username || base.password || (base.protocol !== "https:" &&
      !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname)))) return null;
    return new URL("/q/" + encodeURIComponent(slug), base.origin).href;
  } catch { return null; }
}
