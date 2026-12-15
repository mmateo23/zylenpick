import "server-only";

import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { cityDisplayName } from "@/features/cities/identity";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Database, Json } from "@/types/database";
import { getEventBySlug, getMadridDate, getUpcomingEvents, publicEvents, type PublicEvent } from "./events";
import type { AgendaDraft } from "./agenda-admin";
import type { ScoutSource } from "./scout-import";

type Publication = AgendaDraft & { city: PublicEvent["city"]; category: string; sources: ScoutSource[]; verifiedOn: string };

function toPublicEvent(slug: string, value: Json | null): PublicEvent {
  const content = value as Publication;
  const category = content.category.replaceAll("-", " ");
  const heading = category.charAt(0).toUpperCase() + category.slice(1);
  const [source] = content.sources;
  return {
    slug, title: content.title, shortTitle: content.title, eyebrow: heading,
    description: content.description, summary: content.description,
    startsOn: content.startsOn, endsOn: content.endsOn, startsAt: content.startsAt, endsAt: content.endsAt,
    city: { ...content.city, name: cityDisplayName(content.city.slug, content.city.name) },
    locationLabel: content.locationLabel, venueNote: content.venueNote ?? undefined,
    organizer: content.organizer ?? undefined,
    sourceUrl: source.url, sourceLabel: source.publisher, sources: content.sources, verifiedOn: content.verifiedOn,
    tags: [heading], highlights: [], schedule: [],
  };
}

async function readAgenda({ slug, today }: { slug?: string; today?: string } = {}) {
  if (!isSupabaseConfigured()) return [];
  // The same public projection is used for visitors and signed-in administrators.
  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, next: { revalidate: 300, tags: ["public-agenda"] } }) },
  });
  const query = db.from("agenda_events").select("slug,published_content").abortSignal(AbortSignal.timeout(3500));
  if (slug) query.eq("slug", slug);
  if (today) query.gte("public_ends_on", today);
  try {
    const { data, error } = await query.order("public_ends_on", { ascending: false }).order("slug").limit(slug ? 1 : 1000);
    if (error) return [];
    return data.map(({ slug, published_content }) => toPublicEvent(slug, published_content));
  } catch {
    return [];
  }
}

export async function getPublishedUpcomingEvents(today = getMadridDate()) {
  const records = await readAgenda({ today });
  return [...getUpcomingEvents(today), ...records].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

export async function getPublishedAgenda() {
  return [...publicEvents, ...await readAgenda()];
}

export const getPublishedEventBySlug = cache(async (slug: string) =>
  getEventBySlug(slug) ?? (await readAgenda({ slug }))[0] ?? null,
);
