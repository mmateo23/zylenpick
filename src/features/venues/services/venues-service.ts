import { cache } from "react";
import { cityDisplayName } from "@/features/cities/identity";

import { getVenueOpeningStatus, normalizeOpeningHours } from "@/features/venues/opening-hours";
import { normalizePriceDisplayMode } from "@/features/pricing/price-display";
import {
  DEFAULT_VENUE_QR_FAVORITES_COPY,
  normalizeVenueQrFavoritesCopy,
} from "@/features/venues/qr-content";
import type {
  HomeShowcaseItem,
  MenuItemAllergen,
  VenueDetails,
  VenueListItem,
  VenueMenuItem,
} from "@/features/venues/types";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function isMissingVenueFeaturedColumnError(message: string) {
  return message.toLowerCase().includes("venues.is_featured");
}

function isMissingHomeFeaturedColumnError(message: string) {
  return message.toLowerCase().includes("menu_items.is_home_featured");
}

function isMissingMenuItemAllergensColumnError(message: string) {
  return message.toLowerCase().includes("menu_items.allergens");
}

function isMissingMenuItemGalleryColumnError(message: string) {
  return message.toLowerCase().includes("menu_items.gallery_image_urls");
}

function isMissingSubscriptionTierColumnError(message: string) {
  return message.toLowerCase().includes("subscription_tier");
}

function isMissingPricesVisibleColumnError(message: string) {
  return message.toLowerCase().includes("prices_visible");
}

function isMissingVenueQrColumnError(message: string) {
  const normalizedMessage = message.toLowerCase();

  return (
    normalizedMessage.includes("qr_enabled") ||
    normalizedMessage.includes("qr_hero_image_url") ||
    normalizedMessage.includes("qr_show_nearby") ||
    normalizedMessage.includes("qr_favorites_eyebrow") ||
    normalizedMessage.includes("qr_favorites_title") ||
    normalizedMessage.includes("qr_favorites_description") ||
    normalizedMessage.includes("qr_host_name") ||
    normalizedMessage.includes("qr_hero_tagline") ||
    normalizedMessage.includes("qr_story")
  );
}

function isMissingPriceDisplayColumnError(message: string) {
  const normalizedMessage = message.toLowerCase();

  return (
    normalizedMessage.includes("price_display_mode") ||
    normalizedMessage.includes("price_display_text")
  );
}

function isMissingCityHeroVideoColumnError(message: string) {
  return message.toLowerCase().includes("hero_video_url");
}

export type CitySummary = {
  id: string;
  slug: string;
  name: string;
  region: string | null;
  heroImageUrl: string | null;
  heroVideoUrl: string | null;
};

const knownMenuItemAllergens = new Set<MenuItemAllergen>([
  "gluten",
  "crustaceos",
  "huevo",
  "pescado",
  "cacahuetes",
  "soja",
  "leche",
  "frutos_de_cascara",
  "apio",
  "mostaza",
  "sesamo",
  "sulfitos",
  "altramuces",
  "moluscos",
]);

function mapMenuItemAllergens(value?: string[] | null): MenuItemAllergen[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((allergen): allergen is MenuItemAllergen =>
    knownMenuItemAllergens.has(allergen as MenuItemAllergen),
  );
}

function mapVenueListItem(row: {
  id: string;
  slug: string;
  name: string;
  discovery_category: string | null;
  description: string | null;
  cover_url: string | null;
  address: string | null;
  latitude?: number | null;
  longitude?: number | null;
  pickup_eta_min: number | null;
  is_featured: boolean;
  is_verified: boolean;
  subscription_active: boolean;
  prices_visible?: boolean;
  subscription_tier?: "basic" | "oro" | "titanio" | null;
  opening_hours?: unknown;
  manual_open_status?: boolean | null;
}): VenueListItem {
  const openingHours = normalizeOpeningHours(row.opening_hours);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    discoveryCategory: row.discovery_category,
    description: row.description,
    coverUrl: row.cover_url,
    address: row.address,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    pickupEtaMin: row.pickup_eta_min,
    isFeatured: row.is_featured,
    isVerified: row.is_verified,
    subscriptionActive: row.subscription_active,
    subscriptionTier: row.subscription_tier ?? "basic",
    pricesVisible: row.prices_visible ?? false,
    openingHours,
    manualOpenStatus: row.manual_open_status ?? null,
  };
}

function mapVenueMenuItem(row: {
  id: string;
  name: string;
  description: string | null;
  price_amount: number;
  currency: string;
  price_display_mode?: string | null;
  price_display_text?: string | null;
  image_url: string | null;
  gallery_image_urls?: string[] | null;
  allergens?: string[] | null;
  category_name: string | null;
  is_featured: boolean;
  is_home_featured: boolean;
  is_pickup_month_highlight: boolean;
}, allowGallery = false): VenueMenuItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    priceAmount: row.price_amount,
    currency: row.currency,
    priceDisplayMode: normalizePriceDisplayMode(row.price_display_mode),
    priceDisplayText: row.price_display_text?.trim() || null,
    imageUrl: row.image_url,
    galleryImageUrls: allowGallery
      ? (row.gallery_image_urls ?? []).map((url) => url.trim()).filter(Boolean).slice(0, 2)
      : [],
    categoryName: row.category_name,
    allergens: mapMenuItemAllergens(row.allergens),
    isFeatured: row.is_featured,
    isHomeFeatured: row.is_home_featured,
    isPickupMonthHighlight: row.is_pickup_month_highlight,
  };
}

function mapHomeShowcaseItem(row: {
  id: string;
  name: string;
  description: string | null;
  price_amount: number;
  currency: string;
  price_display_mode?: string | null;
  price_display_text?: string | null;
  image_url: string | null;
  gallery_image_urls?: string[] | null;
  allergens?: string[] | null;
  category_name: string | null;
  is_featured: boolean;
  is_home_featured: boolean;
  is_pickup_month_highlight: boolean;
  venues: {
    id: string;
    slug: string;
    name: string;
    address: string | null;
    phone?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    logo_url?: string | null;
    cover_url: string | null;
    pickup_eta_min: number | null;
    subscription_active: boolean;
    prices_visible?: boolean;
    subscription_tier?: "basic" | "oro" | "titanio" | null;
    cities: {
      slug: string;
      name: string;
    };
  };
}): HomeShowcaseItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    priceAmount: row.price_amount,
    currency: row.currency,
    priceDisplayMode: normalizePriceDisplayMode(row.price_display_mode),
    priceDisplayText: row.price_display_text?.trim() || null,
    imageUrl: row.image_url,
    galleryImageUrls: row.venues.subscription_active
      ? (row.gallery_image_urls ?? [])
          .map((url) => url.trim())
          .filter(Boolean)
          .slice(0, 2)
      : [],
    categoryName: row.category_name,
    allergens: mapMenuItemAllergens(row.allergens),
    pickupEtaMin: row.venues.pickup_eta_min,
    isFeatured: row.is_featured,
    isHomeFeatured: row.is_home_featured,
    isPickupMonthHighlight: row.is_pickup_month_highlight,
    venue: {
      id: row.venues.id,
      slug: row.venues.slug,
      name: row.venues.name,
      address: row.venues.address,
      phone: row.venues.phone ?? null,
      latitude: row.venues.latitude ?? null,
      longitude: row.venues.longitude ?? null,
      logoUrl: row.venues.logo_url ?? null,
      coverUrl: row.venues.cover_url,
      citySlug: row.venues.cities.slug,
      cityName: row.venues.cities.name,
      subscriptionActive: row.venues.subscription_active,
      subscriptionTier: row.venues.subscription_tier ?? "basic",
      pricesVisible: row.venues.prices_visible ?? false,
    },
  };
}

export async function getCityBySlug(
  citySlug: string,
): Promise<CitySummary | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("cities")
    .select("id, slug, name, region, hero_image_url, hero_video_url")
    .eq("slug", citySlug)
    .eq("is_active", true)
    .maybeSingle();

  if (error && isMissingCityHeroVideoColumnError(error.message)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("cities")
      .select("id, slug, name, region, hero_image_url")
      .eq("slug", citySlug)
      .eq("is_active", true)
      .maybeSingle();

    if (fallbackError) {
      throw new Error(`Unable to load city: ${fallbackError.message}`);
    }

    if (!fallbackData) {
      return null;
    }

    return {
      id: fallbackData.id,
      slug: fallbackData.slug,
      name: cityDisplayName(fallbackData.slug, fallbackData.name),
      region: fallbackData.region,
      heroImageUrl: fallbackData.hero_image_url,
      heroVideoUrl: null,
    };
  }

  if (error) {
    throw new Error(`Unable to load city: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return {
    id: data.id,
    slug: data.slug,
    name: cityDisplayName(data.slug, data.name),
    region: data.region,
    heroImageUrl: data.hero_image_url,
    heroVideoUrl: data.hero_video_url ?? null,
  };
}

export async function getVenuesByCitySlug(
  citySlug: string,
): Promise<VenueListItem[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("venues")
    .select(
      "id, slug, name, discovery_category, description, cover_url, address, latitude, longitude, pickup_eta_min, opening_hours, manual_open_status, is_featured, is_verified, prices_visible, subscription_active, subscription_tier, cities!inner(slug)",
    )
    .eq("is_active", true)
    .eq("is_published", true)
    .eq("cities.slug", citySlug)
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true });

  if (
    error &&
    (isMissingVenueFeaturedColumnError(error.message) ||
      isMissingSubscriptionTierColumnError(error.message) ||
      isMissingPricesVisibleColumnError(error.message))
  ) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("venues")
      .select(
        "id, slug, name, discovery_category, description, cover_url, address, latitude, longitude, pickup_eta_min, opening_hours, manual_open_status, is_verified, subscription_active, cities!inner(slug)",
      )
      .eq("is_active", true)
      .eq("is_published", true)
      .eq("cities.slug", citySlug)
      .order("sort_order", { ascending: true, nullsFirst: false })
      .order("name", { ascending: true });

    if (fallbackError) {
      throw new Error(`Unable to load venues: ${fallbackError.message}`);
    }

    return fallbackData.map((venue) =>
      mapVenueListItem({
        ...venue,
        is_featured: false,
        prices_visible: false,
        subscription_tier: "basic",
      }),
    );
  }

  if (error) {
    throw new Error(`Unable to load venues: ${error.message}`);
  }

  return data.map(mapVenueListItem);
}

export async function getVenueDetails(
  citySlug: string | null,
  venueSlug: string,
): Promise<VenueDetails | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  let venueQuery = supabase
    .from("venues")
    .select(
      "id, slug, name, discovery_category, description, cover_url, logo_url, address, latitude, longitude, email, phone, website, opening_hours, manual_open_status, pickup_notes, pickup_eta_min, qr_enabled, qr_hero_image_url, qr_show_nearby, qr_favorites_eyebrow, qr_favorites_title, qr_favorites_description, qr_host_name, qr_hero_tagline, qr_story, qr_story_image_urls, is_verified, prices_visible, subscription_active, subscription_tier, cities!inner(slug, name)",
    )
    .eq("slug", venueSlug)
    .eq("is_active", true)
    .eq("is_published", true).eq("capture_status", "complete").eq("cities.is_active", true);

  if (citySlug) {
    venueQuery = venueQuery.eq("cities.slug", citySlug);
  }

  const { data: venue, error: venueError } = await venueQuery.maybeSingle();

  if (
    venueError &&
    (isMissingSubscriptionTierColumnError(venueError.message) ||
      isMissingPricesVisibleColumnError(venueError.message) ||
      isMissingVenueQrColumnError(venueError.message))
  ) {
    let fallbackVenueQuery = supabase
      .from("venues")
      .select(
        "id, slug, name, discovery_category, description, cover_url, logo_url, address, latitude, longitude, email, phone, website, opening_hours, manual_open_status, pickup_notes, pickup_eta_min, is_verified, subscription_active, cities!inner(slug, name)",
      )
      .eq("slug", venueSlug)
      .eq("is_active", true)
      .eq("is_published", true).eq("capture_status", "complete").eq("cities.is_active", true);

    if (citySlug) {
      fallbackVenueQuery = fallbackVenueQuery.eq("cities.slug", citySlug);
    }

    const { data: fallbackVenue, error: fallbackVenueError } =
      await fallbackVenueQuery.maybeSingle();

    if (fallbackVenueError) {
      throw new Error(`Unable to load venue: ${fallbackVenueError.message}`);
    }

    if (!fallbackVenue) {
      return null;
    }

    const { data: menuItems, error: menuError } = await supabase
      .from("menu_items")
      .select(
        "id, name, description, price_amount, price_display_mode, price_display_text, currency, image_url, gallery_image_urls, allergens, category_name, is_featured, is_home_featured, is_pickup_month_highlight",
      )
      .eq("venue_id", fallbackVenue.id)
      .eq("is_available", true).eq("capture_status", "complete")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (
      menuError &&
      (isMissingHomeFeaturedColumnError(menuError.message) ||
        isMissingMenuItemAllergensColumnError(menuError.message) ||
        isMissingMenuItemGalleryColumnError(menuError.message) ||
        isMissingPriceDisplayColumnError(menuError.message))
    ) {
      const { data: fallbackMenuItems, error: fallbackMenuError } = await supabase
        .from("menu_items")
        .select(
          "id, name, description, price_amount, currency, image_url, category_name, is_featured, is_pickup_month_highlight",
        )
        .eq("venue_id", fallbackVenue.id)
        .eq("is_available", true).eq("capture_status", "complete")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });

      if (fallbackMenuError) {
        throw new Error(`Unable to load menu items: ${fallbackMenuError.message}`);
      }

      const openingHours = normalizeOpeningHours(fallbackVenue.opening_hours);
      const openingStatus = getVenueOpeningStatus(openingHours, fallbackVenue.manual_open_status);

      return {
        id: fallbackVenue.id,
        slug: fallbackVenue.slug,
        name: fallbackVenue.name,
        discoveryCategory: fallbackVenue.discovery_category,
        description: fallbackVenue.description,
        coverUrl: fallbackVenue.cover_url,
        logoUrl: fallbackVenue.logo_url,
        address: fallbackVenue.address,
        latitude: fallbackVenue.latitude ?? null,
        longitude: fallbackVenue.longitude ?? null,
        email: fallbackVenue.email,
        phone: fallbackVenue.phone,
        website: fallbackVenue.website,
        pickupNotes: fallbackVenue.pickup_notes,
        pickupEtaMin: fallbackVenue.pickup_eta_min,
        qrEnabled: true,
        qrHeroImageUrl: null,
        qrShowNearby: true,
        qrFavorites: DEFAULT_VENUE_QR_FAVORITES_COPY,
        qrHostName: null,
        qrHeroTagline: null,
        qrStory: null,
        qrStoryImageUrls: [],
        isVerified: fallbackVenue.is_verified,
        subscriptionActive: fallbackVenue.subscription_active,
        subscriptionTier: "basic",
        pricesVisible: false,
        openingHours,
        manualOpenStatus: openingStatus.source === "manual" ? openingStatus.isOpenNow : null,
    isOpenNow: openingStatus.isOpenNow,
        city: {
          slug: fallbackVenue.cities.slug,
          name: cityDisplayName(fallbackVenue.cities.slug, fallbackVenue.cities.name),
        },
        menuItems: fallbackMenuItems.map((item) =>
          mapVenueMenuItem({
            ...item,
            is_home_featured: false,
            allergens: [],
          }, false),
        ),
      };
    }

    if (menuError) {
      throw new Error(`Unable to load menu items: ${menuError.message}`);
    }

    const openingHours = normalizeOpeningHours(fallbackVenue.opening_hours);
    const openingStatus = getVenueOpeningStatus(openingHours, fallbackVenue.manual_open_status);

    return {
      id: fallbackVenue.id,
      slug: fallbackVenue.slug,
      name: fallbackVenue.name,
      discoveryCategory: fallbackVenue.discovery_category,
      description: fallbackVenue.description,
      coverUrl: fallbackVenue.cover_url,
      logoUrl: fallbackVenue.logo_url,
      address: fallbackVenue.address,
      latitude: fallbackVenue.latitude ?? null,
      longitude: fallbackVenue.longitude ?? null,
      email: fallbackVenue.email,
      phone: fallbackVenue.phone,
      website: fallbackVenue.website,
      pickupNotes: fallbackVenue.pickup_notes,
      pickupEtaMin: fallbackVenue.pickup_eta_min,
      qrEnabled: true,
      qrHeroImageUrl: null,
      qrShowNearby: true,
      qrFavorites: DEFAULT_VENUE_QR_FAVORITES_COPY,
      qrHostName: null,
      qrHeroTagline: null,
      qrStory: null,
      qrStoryImageUrls: [],
      isVerified: fallbackVenue.is_verified,
      subscriptionActive: fallbackVenue.subscription_active,
      subscriptionTier: "basic",
      pricesVisible: false,
      openingHours,
      manualOpenStatus: openingStatus.source === "manual" ? openingStatus.isOpenNow : null,
    isOpenNow: openingStatus.isOpenNow,
      city: {
        slug: fallbackVenue.cities.slug,
        name: cityDisplayName(fallbackVenue.cities.slug, fallbackVenue.cities.name),
      },
        menuItems: menuItems.map((item) =>
          mapVenueMenuItem(item, fallbackVenue.subscription_active),
        ),
    };
  }

  if (venueError) {
    throw new Error(`Unable to load venue: ${venueError.message}`);
  }

  if (!venue) {
    return null;
  }

  const { data: menuItems, error: menuError } = await supabase
    .from("menu_items")
    .select(
      "id, name, description, price_amount, price_display_mode, price_display_text, currency, image_url, gallery_image_urls, allergens, category_name, is_featured, is_home_featured, is_pickup_month_highlight",
    )
    .eq("venue_id", venue.id)
    .eq("is_available", true).eq("capture_status", "complete")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (
    menuError &&
    (isMissingHomeFeaturedColumnError(menuError.message) ||
      isMissingMenuItemAllergensColumnError(menuError.message) ||
      isMissingMenuItemGalleryColumnError(menuError.message) ||
      isMissingPriceDisplayColumnError(menuError.message))
  ) {
    const { data: fallbackMenuItems, error: fallbackMenuError } = await supabase
      .from("menu_items")
      .select(
        "id, name, description, price_amount, currency, image_url, category_name, is_featured, is_pickup_month_highlight",
      )
      .eq("venue_id", venue.id)
      .eq("is_available", true).eq("capture_status", "complete")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (fallbackMenuError) {
      throw new Error(`Unable to load menu items: ${fallbackMenuError.message}`);
    }

    const openingHours = normalizeOpeningHours(venue.opening_hours);
    const openingStatus = getVenueOpeningStatus(openingHours, venue.manual_open_status);

    return {
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      discoveryCategory: venue.discovery_category,
      description: venue.description,
      coverUrl: venue.cover_url,
      logoUrl: venue.logo_url,
      address: venue.address,
      latitude: venue.latitude ?? null,
      longitude: venue.longitude ?? null,
      email: venue.email,
      phone: venue.phone,
      website: venue.website,
      pickupNotes: venue.pickup_notes,
      pickupEtaMin: venue.pickup_eta_min,
      qrEnabled: venue.qr_enabled ?? true,
      qrHeroImageUrl: venue.qr_hero_image_url,
      qrShowNearby: venue.qr_show_nearby ?? true,
      qrFavorites: normalizeVenueQrFavoritesCopy({
        eyebrow: venue.qr_favorites_eyebrow,
        title: venue.qr_favorites_title,
        description: venue.qr_favorites_description,
      }),
      qrHostName: venue.qr_host_name?.trim() || null,
      qrHeroTagline: venue.qr_hero_tagline?.trim() || null,
      qrStory: venue.qr_story?.trim() || null,
      qrStoryImageUrls: (venue.qr_story_image_urls ?? [])
        .map((url) => url.trim())
        .filter(Boolean)
        .slice(0, 3),
      isVerified: venue.is_verified,
      subscriptionActive: venue.subscription_active,
      subscriptionTier: venue.subscription_tier ?? "basic",
      pricesVisible: venue.prices_visible ?? false,
      openingHours,
      manualOpenStatus: openingStatus.source === "manual" ? openingStatus.isOpenNow : null,
    isOpenNow: openingStatus.isOpenNow,
      city: {
        slug: venue.cities.slug,
        name: cityDisplayName(venue.cities.slug, venue.cities.name),
      },
      menuItems: fallbackMenuItems.map((item) =>
        mapVenueMenuItem({
          ...item,
          is_home_featured: false,
          allergens: [],
        }, false),
      ),
    };
  }

  if (menuError) {
    throw new Error(`Unable to load menu items: ${menuError.message}`);
  }

  const openingHours = normalizeOpeningHours(venue.opening_hours);
  const openingStatus = getVenueOpeningStatus(openingHours, venue.manual_open_status);

  return {
    id: venue.id,
    slug: venue.slug,
    name: venue.name,
    discoveryCategory: venue.discovery_category,
    description: venue.description,
    coverUrl: venue.cover_url,
    logoUrl: venue.logo_url,
    address: venue.address,
    latitude: venue.latitude ?? null,
    longitude: venue.longitude ?? null,
    email: venue.email,
    phone: venue.phone,
    website: venue.website,
    pickupNotes: venue.pickup_notes,
      pickupEtaMin: venue.pickup_eta_min,
      qrEnabled: venue.qr_enabled ?? true,
      qrHeroImageUrl: venue.qr_hero_image_url,
      qrShowNearby: venue.qr_show_nearby ?? true,
      qrFavorites: normalizeVenueQrFavoritesCopy({
        eyebrow: venue.qr_favorites_eyebrow,
        title: venue.qr_favorites_title,
        description: venue.qr_favorites_description,
      }),
      qrHostName: venue.qr_host_name?.trim() || null,
      qrHeroTagline: venue.qr_hero_tagline?.trim() || null,
      qrStory: venue.qr_story?.trim() || null,
      qrStoryImageUrls: (venue.qr_story_image_urls ?? [])
        .map((url) => url.trim())
        .filter(Boolean)
        .slice(0, 3),
      isVerified: venue.is_verified,
      subscriptionActive: venue.subscription_active,
      subscriptionTier: venue.subscription_tier ?? "basic",
      pricesVisible: venue.prices_visible ?? false,
      openingHours,
    manualOpenStatus: openingStatus.source === "manual" ? openingStatus.isOpenNow : null,
    isOpenNow: openingStatus.isOpenNow,
    city: {
      slug: venue.cities.slug,
      name: cityDisplayName(venue.cities.slug, venue.cities.name),
    },
    menuItems: menuItems.map((item) =>
      mapVenueMenuItem(item, venue.subscription_active),
    ),
  };
}

export const getVenueDetailsBySlug = cache(async (venueSlug: string) =>
  getVenueDetails(null, venueSlug),
);

export class ShowcaseTransportError extends Error {}

export async function getHomeShowcase(): Promise<{
  featuredItems: HomeShowcaseItem[];
  latestItems: HomeShowcaseItem[];
}> {
  if (!isSupabaseConfigured()) {
    return {
      featuredItems: [],
      latestItems: [],
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error, status } = await supabase
    .from("menu_items")
    .select(
      "id, name, description, price_amount, price_display_mode, price_display_text, currency, image_url, gallery_image_urls, allergens, category_name, is_featured, is_home_featured, is_pickup_month_highlight, venues!inner(id, slug, name, address, phone, latitude, longitude, logo_url, cover_url, pickup_eta_min, prices_visible, subscription_active, subscription_tier, is_active, is_published, cities!inner(slug, name))",
    )
    .eq("is_available", true)
    .eq("venues.is_active", true)
    .eq("venues.is_published", true)
    .not("image_url", "is", null)
    .order("is_home_featured", { ascending: false })
    .order("is_featured", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true })
    .limit(60);

  if (
    error &&
    (isMissingHomeFeaturedColumnError(error.message) ||
      isMissingMenuItemAllergensColumnError(error.message) ||
      isMissingSubscriptionTierColumnError(error.message) ||
      isMissingPricesVisibleColumnError(error.message) ||
      isMissingMenuItemGalleryColumnError(error.message) ||
      isMissingPriceDisplayColumnError(error.message))
  ) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("menu_items")
      .select(
        "id, name, description, price_amount, currency, image_url, category_name, is_featured, is_pickup_month_highlight, venues!inner(id, slug, name, address, phone, latitude, longitude, logo_url, cover_url, pickup_eta_min, subscription_active, is_active, is_published, cities!inner(slug, name))",
      )
      .eq("is_available", true)
      .eq("venues.is_active", true)
      .eq("venues.is_published", true)
      .not("image_url", "is", null)
      .order("is_featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .limit(60);

    if (fallbackError) {
      throw new Error(`Unable to load home showcase: ${fallbackError.message}`);
    }

    const featuredRows = fallbackData.filter((item) => item.is_featured);
    const regularRows = fallbackData.filter((item) => !item.is_featured);
    const featuredItems = [...featuredRows, ...regularRows].map((item) =>
        mapHomeShowcaseItem({
          ...item,
          allergens: [],
          is_home_featured: false,
          venues: {
            ...item.venues,
            prices_visible: false,
            subscription_tier: "basic",
          },
        }),
      );
    const latestItems = regularRows.map((item) =>
      mapHomeShowcaseItem({
        ...item,
        allergens: [],
        is_home_featured: false,
        venues: {
          ...item.venues,
          prices_visible: false,
          subscription_tier: "basic",
        },
      }),
    );

    return {
      featuredItems,
      latestItems:
        latestItems.length > 0 ? latestItems : featuredItems.slice(0, 6),
    };
  }

  if (error) {
    if (status === 0 && error.code === "" && error.message === "TypeError: fetch failed") {
      throw new ShowcaseTransportError(`Unable to load home showcase: ${error.message}`);
    }
    throw new Error(`Unable to load home showcase: ${error.message}`);
  }

  const homeFeaturedRows = data.filter((item) => item.is_home_featured);
  const featuredRows = data.filter(
    (item) => !item.is_home_featured && item.is_featured,
  );
  const regularRows = data.filter(
    (item) => !item.is_home_featured && !item.is_featured,
  );

  // Priorizamos los platos de home y completamos con destacados y resto si faltan.
  const featuredItems = [...homeFeaturedRows, ...featuredRows, ...regularRows].map(
    mapHomeShowcaseItem,
  );
  const latestItems = regularRows.map(mapHomeShowcaseItem);

  return {
    featuredItems,
    latestItems:
      latestItems.length > 0 ? latestItems : featuredItems.slice(0, 6),
  };
}
