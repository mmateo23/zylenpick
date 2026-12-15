import "server-only";
import { createClient } from "@supabase/supabase-js";
import { cityDisplayName } from "@/features/cities/identity";
import { publicLabel } from "@/features/pricing/public-label";
import { screenVenueId, type ScreenPiece } from "@/features/screen/model";

import type { Database } from "@/types/database";

// Ignore signed-in cookies (including staff sessions) for both public surfaces.
function catalogue() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }) },
  });
}

// Public projection, even for the merchant preview. No cookies or privileged reads.
export async function businessCatalogue(venueId: string, limit?: number) {
  if (!screenVenueId.test(venueId)) return null;
  const db = catalogue();
  const signal = AbortSignal.timeout(4500);
  const { data: venue, error } = await db.from("venues")
    .select("id,slug,address,cover_url,logo_url,prices_visible,qr_enabled,cities!inner(slug,name)")
    .eq("id", venueId).eq("is_active", true).eq("is_published", true)
    .eq("capture_status","complete").eq("cities.is_active", true).abortSignal(signal).maybeSingle();
  if (error) throw new Error("No se pudo consultar la ficha.");
  if (!venue?.cities) return null;
  const items = db.from("menu_items")
    .select("id,name,image_url,is_featured,price_amount,currency,price_display_mode,price_display_text")
    .eq("venue_id", venue.id).eq("is_available", true).eq("capture_status", "complete")
    .order("is_featured", {ascending:false}).order("sort_order").order("name").abortSignal(signal);
  const result = await (limit ? items.limit(limit) : items);
  if (result.error) throw new Error("No se pudo consultar el catálogo.");
  return {
    href: `/zonas/${encodeURIComponent(venue.cities.slug)}/venues/${encodeURIComponent(venue.slug)}`,
    slug: venue.slug, qr: venue.qr_enabled, city: cityDisplayName(venue.cities.slug, venue.cities.name), address: venue.address,
    logo: venue.logo_url, cover: venue.cover_url,
    products: result.data.map(item => ({
      id: item.id, name: item.name, photo: item.image_url, featured: item.is_featured,
      price: publicLabel(item, venue.prices_visible),
    })),
  };
}

export type CardCatalogue = Awaited<ReturnType<typeof businessCatalogue>>;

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
