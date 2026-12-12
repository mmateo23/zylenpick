import "server-only";
import { createClient } from "@supabase/supabase-js";
import { cardOrigin } from "@/features/card/config";
import { getCardDestination, type PickyaCard } from "@/features/card/model";
import { publicLabel } from "@/features/pricing/public-label";
import { screenVenueId, type ScreenPiece } from "@/features/screen/model";
import { getSiteUrl } from "@/lib/seo";
import type { Database } from "@/types/database";

// Ignore signed-in cookies (including staff sessions) for both public surfaces.
function catalogue() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }) },
  });
}

export async function cardCatalogue(card: PickyaCard) {
  if (!card.active) return null;
  try {
    const db = catalogue();
    const signal = AbortSignal.timeout(2500);
    const target = new URL(card.destination);
    const site = getCardDestination(getSiteUrl());
    const own = [cardOrigin(), site && new URL(site).origin, "https://www.pickyalo.com", "https://pickyalo.com"]
      .includes(target.origin);
    const { data } = await db.from("venues")
      .select("id,slug,address,cover_url,logo_url,website,prices_visible,cities!inner(slug,name)")
      .eq("name", card.organization).eq("is_active", true).eq("is_published", true)
      .eq("capture_status", "complete").eq("cities.is_active", true).abortSignal(signal);
    // read_venue_card does not expose a venue id. Never match by name alone.
    const candidates = data?.flatMap(venue => {
      if (!venue.cities) return [];
      const href = `/zonas/${encodeURIComponent(venue.cities.slug)}/venues/${encodeURIComponent(venue.slug)}`;
      if (!(own && target.pathname === href) &&
        !(venue.website && getCardDestination(venue.website) === target.href)) return [];
      return [{ venue, href, city: venue.cities.name }];
    });
    if (candidates?.length !== 1) return null;
    const [{ venue, href, city }] = candidates;
    const { data: items } = await db.from("menu_items")
      .select("id,name,image_url,is_featured,price_amount,currency,price_display_mode,price_display_text")
      .eq("venue_id", venue.id).eq("is_available", true).eq("capture_status", "complete")
      .order("is_featured", { ascending: false }).order("sort_order").order("name").limit(6).abortSignal(signal);
    return {
      href, city, address: venue.address, logo: venue.logo_url, cover: venue.cover_url,
      products: (items ?? []).map(item => ({
        id: item.id, name: item.name, photo: item.image_url, featured: item.is_featured,
        price: publicLabel(item, venue.prices_visible),
      })),
    };
  } catch {
    return null; // A missing public catalogue must not block contact or Wallet.
  }
}

export type CardCatalogue = Awaited<ReturnType<typeof cardCatalogue>>;

export async function labelScreenProducts(sources: ScreenPiece[]) {
  const ids = sources.filter(s => s.kind === "product" && s.id.startsWith("product:"))
    .map(s => s.id.slice(8)).filter(id => screenVenueId.test(id));
  if (!ids.length) return;
  try {
    const { data } = await catalogue().from("menu_items")
      .select("id,venue_id,price_amount,currency,price_display_mode,price_display_text,venues!inner(name,prices_visible,cities!inner(slug))")
      .in("id", ids).eq("is_available", true).eq("capture_status", "complete")
      .eq("venues.is_published", true).eq("venues.is_active", true).eq("venues.capture_status", "complete")
      .eq("venues.cities.is_active", true).abortSignal(AbortSignal.timeout(1800));
    if (!data?.length || new Set(data.map(row => row.venue_id)).size !== 1) return;
    const matches = new Map(data.map(row => ["product:" + row.id, row]));
    for (const source of sources) {
      const row = matches.get(source.id);
      if (source.kind !== "product" || !row?.venues) continue;
      source.merchant = row.venues.name;
      source.price = publicLabel(row, row.venues.prices_visible);
    }
  } catch {
    // Keep the authorised playlist unchanged when optional metadata is unavailable.
  }
}
