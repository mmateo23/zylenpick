import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import {
  createAdminDataClient,
  createAdminMutationClient,
} from "@/features/admin/services/admin-auth";
import { removeScoutMedia } from "@/features/admin/services/scout-storage-cleanup";
import {
  normalizePriceDisplayMode,
  type PriceDisplayMode,
} from "@/features/pricing/price-display";
import type { MenuItemAllergen } from "@/features/venues/types";

export type AdminVenueContext = {
  id: string;
  name: string;
  slug: string;
  subscriptionActive: boolean;
  subscriptionTier: "basic" | "oro" | "titanio";
};

export type AdminMenuItemListItem = {
  id: string;
  name: string;
  venueId: string;
  venueName: string | null;
  cityId: string | null;
  cityName: string | null;
  categoryName: string | null;
  imageUrl: string | null;
  priceAmount: number;
  currency: string;
  sortOrder: number;
  isAvailable: boolean;
  isFeatured: boolean;
  isHomeFeatured: boolean;
  isPickupMonthHighlight: boolean;
  captureStatus: "pending" | "complete";
};

export type AdminMenuItemListResult = {
  items: AdminMenuItemListItem[];
  total: number;
  page: number;
  pageSize: number;
};

export type AdminHighlightedVenueListItem = {
  id: string;
  name: string;
  slug: string;
  coverUrl: string | null;
  cityId: string | null;
  cityName: string | null;
  isFeatured: boolean;
};

export type AdminMenuItemFormValues = {
  id: string;
  venueId: string;
  name: string;
  description: string;
  price: string;
  priceDisplayMode: PriceDisplayMode;
  priceDisplayText: string;
  categoryName: string;
  imageUrl: string;
  galleryImageUrls: string[];
  sortOrder: string;
  isAvailable: boolean;
  isFeatured: boolean;
  isHomeFeatured: boolean;
  isPickupMonthHighlight: boolean;
  allergens: MenuItemAllergen[];
  captureStatus?: "pending" | "complete";
  scoutNote?: string;
};

type NormalizedMenuItemFormValues = Omit<AdminMenuItemFormValues, "id" | "venueId">;

type PublicVenuePathContext = {
  citySlug: string;
  venueSlug: string;
};

function isMissingFeaturedColumnError(message: string) {
  return message.toLowerCase().includes("menu_items.is_featured");
}

function isMissingPickupMonthHighlightColumnError(message: string) {
  return message
    .toLowerCase()
    .includes("menu_items.is_pickup_month_highlight");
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

function isMissingHighlightColumnError(message: string) {
  return (
    isMissingFeaturedColumnError(message) ||
    isMissingHomeFeaturedColumnError(message) ||
    isMissingPickupMonthHighlightColumnError(message)
  );
}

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

function normalizeMenuItemAllergens(values: FormDataEntryValue[]) {
  return values
    .map((value) => String(value))
    .filter((value): value is MenuItemAllergen =>
      knownMenuItemAllergens.has(value as MenuItemAllergen),
    );
}

function parsePriceToMinorUnits(price: string) {
  const normalizedValue = price.replace(",", ".").trim();

  if (!normalizedValue) {
    throw new Error("El precio es obligatorio.");
  }

  const parsedValue = Number(normalizedValue);

  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    throw new Error("El precio no es válido.");
  }

  return Math.round(parsedValue * 100);
}

function normalizeMenuItemFormValues(formData: FormData): NormalizedMenuItemFormValues {
  return {
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    price: String(formData.get("price") ?? "").trim(),
    priceDisplayMode: normalizePriceDisplayMode(
      String(formData.get("priceDisplayMode") ?? "fixed"),
    ),
    priceDisplayText: String(formData.get("priceDisplayText") ?? "").trim(),
    categoryName: String(formData.get("categoryName") ?? "").trim(),
    imageUrl: String(formData.get("imageUrl") ?? "").trim(),
    galleryImageUrls: formData
      .getAll("galleryImageUrls")
      .map((value) => String(value).trim())
      .filter(Boolean)
      .slice(0, 2),
    sortOrder: String(formData.get("sortOrder") ?? "").trim(),
    isAvailable: formData.get("isAvailable") === "on",
    isFeatured: formData.get("isFeatured") === "on",
    isHomeFeatured: formData.get("isHomeFeatured") === "on",
    isPickupMonthHighlight: formData.get("isPickupMonthHighlight") === "on",
    allergens: normalizeMenuItemAllergens(formData.getAll("allergens")),
  };
}

async function getPublicVenuePathContextById(
  venueId: string,
): Promise<PublicVenuePathContext | null> {
  const supabase = await createAdminDataClient();
  const { data, error } = await supabase
    .from("venues")
    .select("slug, cities!inner(slug)")
    .eq("id", venueId)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load public venue path: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return {
    citySlug: data.cities.slug,
    venueSlug: data.slug,
  };
}

function revalidatePublicVenuePaths(pathContext: PublicVenuePathContext | null) {
  if (!pathContext) {
    revalidatePath("/");
    return;
  }

  revalidatePath("/");
  revalidatePath("/zonas");
  revalidatePath(`/zonas/${pathContext.citySlug}`);
  revalidatePath(`/zonas/${pathContext.citySlug}/venues/${pathContext.venueSlug}`);
}

export async function getAdminVenueContext(
  venueId: string,
): Promise<AdminVenueContext | null> {
  const supabase = await createAdminDataClient();
  const { data, error } = await supabase
    .from("venues")
    .select("id, name, slug, subscription_active, subscription_tier")
    .eq("id", venueId)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load admin venue context: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    subscriptionActive: data.subscription_active,
    subscriptionTier: data.subscription_tier ?? "basic",
  };
}

export async function getAdminMenuItemsByVenueId(
  venueId: string,
  {
    query = "",
    status = "",
    page = 1,
    pageSize = 25,
  }: {
    query?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<AdminMenuItemListResult> {
  const supabase = await createAdminDataClient();
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * pageSize;
  let baseQuery = supabase
    .from("menu_items")
    .select(
      "id, venue_id, name, category_name, image_url, price_amount, currency, sort_order, is_available, is_featured, is_home_featured, is_pickup_month_highlight, capture_status, venues(name, city_id, cities(name))",
      { count: "exact" },
    )
    .eq("venue_id", venueId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .range(from, from + pageSize - 1);

  if (query.trim()) baseQuery = baseQuery.ilike("name", `%${query.trim()}%`);
  if (status === "available") baseQuery = baseQuery.eq("is_available", true);
  if (status === "paused") baseQuery = baseQuery.eq("is_available", false).neq("capture_status", "pending");
  if (status === "pending") baseQuery = baseQuery.eq("capture_status", "pending");

  const { data, error, count } = await baseQuery;

  if (error && isMissingHighlightColumnError(error.message)) {
    let fallbackQuery = supabase
      .from("menu_items")
      .select(
        "id, venue_id, name, category_name, image_url, price_amount, currency, sort_order, is_available, capture_status, venues(name, city_id, cities(name))",
        { count: "exact" },
      )
      .eq("venue_id", venueId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);

    if (query.trim()) fallbackQuery = fallbackQuery.ilike("name", `%${query.trim()}%`);
    if (status === "available") fallbackQuery = fallbackQuery.eq("is_available", true);
    if (status === "paused") fallbackQuery = fallbackQuery.eq("is_available", false).neq("capture_status", "pending");
    if (status === "pending") fallbackQuery = fallbackQuery.eq("capture_status", "pending");

    const { data: fallbackData, error: fallbackError, count: fallbackCount } =
      await fallbackQuery;

    if (fallbackError) {
      throw new Error(`Unable to load admin menu items: ${fallbackError.message}`);
    }

    return {
      items: fallbackData.map((item) => ({
        id: item.id,
        name: item.name,
        venueId: item.venue_id,
        venueName: item.venues?.name ?? null,
        cityId: item.venues?.city_id ?? null,
        cityName: item.venues?.cities?.name ?? null,
        categoryName: item.category_name,
        imageUrl: item.image_url,
        priceAmount: item.price_amount,
        currency: item.currency,
        sortOrder: item.sort_order,
        isAvailable: item.is_available,
        isFeatured: false,
        isHomeFeatured: false,
        isPickupMonthHighlight: false,
        captureStatus: item.capture_status === "pending" ? "pending" : "complete",
      })),
      total: fallbackCount ?? 0,
      page: safePage,
      pageSize,
    };
  }

  if (error) {
    throw new Error(`Unable to load admin menu items: ${error.message}`);
  }

  return {
    items: data.map((item) => ({
      id: item.id,
      name: item.name,
      venueId: item.venue_id,
      venueName: item.venues?.name ?? null,
      cityId: item.venues?.city_id ?? null,
      cityName: item.venues?.cities?.name ?? null,
      categoryName: item.category_name,
      imageUrl: item.image_url,
      priceAmount: item.price_amount,
      currency: item.currency,
      sortOrder: item.sort_order,
      isAvailable: item.is_available,
      isFeatured: item.is_featured,
      isHomeFeatured: item.is_home_featured,
      isPickupMonthHighlight: item.is_pickup_month_highlight,
      captureStatus: item.capture_status === "pending" ? "pending" : "complete",
    })),
    total: count ?? 0,
    page: safePage,
    pageSize,
  };
}

export async function getAdminMenuItemById(
  venueId: string,
  menuItemId: string,
): Promise<AdminMenuItemFormValues | null> {
  const supabase = await createAdminDataClient();
  const { data, error } = await supabase
    .from("menu_items")
    .select(
      "id, venue_id, name, description, price_amount, price_display_mode, price_display_text, category_name, image_url, gallery_image_urls, allergens, sort_order, is_available, is_featured, is_home_featured, is_pickup_month_highlight, capture_status, scout_note",
    )
    .eq("venue_id", venueId)
    .eq("id", menuItemId)
    .maybeSingle();

  if (
    error &&
    (isMissingMenuItemAllergensColumnError(error.message) ||
      isMissingMenuItemGalleryColumnError(error.message))
  ) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("menu_items")
      .select(
        "id, venue_id, name, description, price_amount, category_name, image_url, sort_order, is_available, is_featured, is_home_featured, is_pickup_month_highlight",
      )
      .eq("venue_id", venueId)
      .eq("id", menuItemId)
      .maybeSingle();

    if (fallbackError) {
      throw new Error(`Unable to load admin menu item: ${fallbackError.message}`);
    }

    if (!fallbackData) {
      return null;
    }

    return {
      id: fallbackData.id,
      venueId: fallbackData.venue_id,
      name: fallbackData.name,
      description: fallbackData.description ?? "",
      price: (fallbackData.price_amount / 100).toFixed(2).replace(".", ","),
      priceDisplayMode: "fixed",
      priceDisplayText: "",
      categoryName: fallbackData.category_name ?? "",
      imageUrl: fallbackData.image_url ?? "",
      galleryImageUrls: [],
      sortOrder: fallbackData.sort_order.toString(),
      isAvailable: fallbackData.is_available,
      isFeatured: fallbackData.is_featured,
      isHomeFeatured: fallbackData.is_home_featured,
      isPickupMonthHighlight: fallbackData.is_pickup_month_highlight,
      allergens: [],
      captureStatus: "complete",
      scoutNote: "",
    };
  }

  if (error && isMissingHighlightColumnError(error.message)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("menu_items")
      .select(
        "id, venue_id, name, description, price_amount, category_name, image_url, sort_order, is_available",
      )
      .eq("venue_id", venueId)
      .eq("id", menuItemId)
      .maybeSingle();

    if (fallbackError) {
      throw new Error(`Unable to load admin menu item: ${fallbackError.message}`);
    }

    if (!fallbackData) {
      return null;
    }

    return {
      id: fallbackData.id,
      venueId: fallbackData.venue_id,
      name: fallbackData.name,
      description: fallbackData.description ?? "",
      price: (fallbackData.price_amount / 100).toFixed(2).replace(".", ","),
      priceDisplayMode: "fixed",
      priceDisplayText: "",
      categoryName: fallbackData.category_name ?? "",
      imageUrl: fallbackData.image_url ?? "",
      galleryImageUrls: [],
      sortOrder: fallbackData.sort_order.toString(),
      isAvailable: fallbackData.is_available,
      isFeatured: false,
      isHomeFeatured: false,
      isPickupMonthHighlight: false,
      allergens: [],
      captureStatus: "complete",
      scoutNote: "",
    };
  }

  if (error) {
    throw new Error(`Unable to load admin menu item: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return {
    id: data.id,
    venueId: data.venue_id,
    name: data.name,
    description: data.description ?? "",
    price: (data.price_amount / 100).toFixed(2).replace(".", ","),
    priceDisplayMode: normalizePriceDisplayMode(data.price_display_mode),
    priceDisplayText: data.price_display_text ?? "",
    categoryName: data.category_name ?? "",
    imageUrl: data.image_url ?? "",
    galleryImageUrls: (data.gallery_image_urls ?? []).slice(0, 2),
    sortOrder: data.sort_order.toString(),
    isAvailable: data.is_available,
    isFeatured: data.is_featured,
    isHomeFeatured: data.is_home_featured,
    isPickupMonthHighlight: data.is_pickup_month_highlight,
    allergens: normalizeMenuItemAllergens(data.allergens ?? []),
    captureStatus: data.capture_status === "pending" ? "pending" : "complete",
    scoutNote: data.scout_note ?? "",
  };
}

export async function createMenuItemAction(venueId: string, formData: FormData) {
  "use server";

  const values = normalizeMenuItemFormValues(formData);
  const priceAmount = parsePriceToMinorUnits(values.price);
  const supabase = await createAdminMutationClient();
  const venue = await getAdminVenueContext(venueId);
  const publicPath = await getPublicVenuePathContextById(venueId);

  const { error } = await supabase.from("menu_items").insert({
    venue_id: venueId,
    name: values.name,
    description: values.description || null,
    price_amount: priceAmount,
    price_display_mode: values.priceDisplayMode,
    price_display_text: values.priceDisplayText || null,
    currency: "EUR",
    image_url: values.imageUrl || null,
    gallery_image_urls: venue?.subscriptionActive ? values.galleryImageUrls : [],
    category_name: values.categoryName || null,
    allergens: values.allergens,
    sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
    is_available: values.isAvailable,
    is_featured: values.isFeatured,
    is_home_featured: values.isHomeFeatured,
    is_pickup_month_highlight: values.isPickupMonthHighlight,
  });

  if (
    error &&
    (isMissingMenuItemAllergensColumnError(error.message) ||
      isMissingMenuItemGalleryColumnError(error.message))
  ) {
    const { error: fallbackError } = await supabase.from("menu_items").insert({
      venue_id: venueId,
      name: values.name,
      description: values.description || null,
      price_amount: priceAmount,
      price_display_mode: values.priceDisplayMode,
      price_display_text: values.priceDisplayText || null,
      currency: "EUR",
      image_url: values.imageUrl || null,
      category_name: values.categoryName || null,
      sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
      is_available: values.isAvailable,
      is_featured: values.isFeatured,
      is_home_featured: values.isHomeFeatured,
      is_pickup_month_highlight: values.isPickupMonthHighlight,
      capture_status: "complete",
    });

    if (fallbackError) {
      throw new Error(`Unable to create menu item: ${fallbackError.message}`);
    }

    revalidatePublicVenuePaths(publicPath);
    redirect(`/panel/locales/${venueId}/platos`);
  }

  if (error && isMissingHighlightColumnError(error.message)) {
    const { error: fallbackError } = await supabase.from("menu_items").insert({
      venue_id: venueId,
      name: values.name,
      description: values.description || null,
      price_amount: priceAmount,
      price_display_mode: values.priceDisplayMode,
      price_display_text: values.priceDisplayText || null,
      currency: "EUR",
      image_url: values.imageUrl || null,
      category_name: values.categoryName || null,
      sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
      is_available: values.isAvailable,
    });

    if (fallbackError) {
      throw new Error(`Unable to create menu item: ${fallbackError.message}`);
    }

    revalidatePublicVenuePaths(publicPath);
    redirect(`/panel/locales/${venueId}/platos`);
  }

  if (error) {
    throw new Error(`Unable to create menu item: ${error.message}`);
  }

  revalidatePublicVenuePaths(publicPath);
  redirect(`/panel/locales/${venueId}/platos`);
}

export async function updateMenuItemAction(
  venueId: string,
  menuItemId: string,
  formData: FormData,
) {
  "use server";

  const values = normalizeMenuItemFormValues(formData);
  const priceAmount = parsePriceToMinorUnits(values.price);
  const supabase = await createAdminMutationClient();
  const venue = await getAdminVenueContext(venueId);
  const publicPath = await getPublicVenuePathContextById(venueId);

  const { error } = await supabase
    .from("menu_items")
    .update({
      name: values.name,
      description: values.description || null,
      price_amount: priceAmount,
      price_display_mode: values.priceDisplayMode,
      price_display_text: values.priceDisplayText || null,
      image_url: values.imageUrl || null,
      ...(venue?.subscriptionActive
        ? { gallery_image_urls: values.galleryImageUrls }
        : {}),
      category_name: values.categoryName || null,
      allergens: values.allergens,
      sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
      is_available: values.isAvailable,
      is_featured: values.isFeatured,
      is_home_featured: values.isHomeFeatured,
      is_pickup_month_highlight: values.isPickupMonthHighlight,
      capture_status: "complete",
    })
    .eq("venue_id", venueId)
    .eq("id", menuItemId);

  if (
    error &&
    (isMissingMenuItemAllergensColumnError(error.message) ||
      isMissingMenuItemGalleryColumnError(error.message))
  ) {
    const { error: fallbackError } = await supabase
      .from("menu_items")
      .update({
        name: values.name,
        description: values.description || null,
        price_amount: priceAmount,
        price_display_mode: values.priceDisplayMode,
        price_display_text: values.priceDisplayText || null,
        image_url: values.imageUrl || null,
        category_name: values.categoryName || null,
        sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
        is_available: values.isAvailable,
        is_featured: values.isFeatured,
        is_home_featured: values.isHomeFeatured,
        is_pickup_month_highlight: values.isPickupMonthHighlight,
        capture_status: "complete",
      })
      .eq("venue_id", venueId)
      .eq("id", menuItemId);

    if (fallbackError) {
      throw new Error(`Unable to update menu item: ${fallbackError.message}`);
    }

    revalidatePublicVenuePaths(publicPath);
    redirect(`/panel/locales/${venueId}/platos`);
  }

  if (error && isMissingHighlightColumnError(error.message)) {
    const { error: fallbackError } = await supabase
      .from("menu_items")
      .update({
        name: values.name,
        description: values.description || null,
        price_amount: priceAmount,
        price_display_mode: values.priceDisplayMode,
        price_display_text: values.priceDisplayText || null,
        image_url: values.imageUrl || null,
        category_name: values.categoryName || null,
        sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
        is_available: values.isAvailable,
        capture_status: "complete",
      })
      .eq("venue_id", venueId)
      .eq("id", menuItemId);

    if (fallbackError) {
      throw new Error(`Unable to update menu item: ${fallbackError.message}`);
    }

    revalidatePublicVenuePaths(publicPath);
    redirect(`/panel/locales/${venueId}/platos`);
  }

  if (error) {
    throw new Error(`Unable to update menu item: ${error.message}`);
  }

  revalidatePublicVenuePaths(publicPath);
  redirect(`/panel/locales/${venueId}/platos`);
}

export async function deleteMenuItemAction(venueId: string, menuItemId: string) {
  "use server";

  const publicPath = await getPublicVenuePathContextById(venueId);
  const supabase = await createAdminMutationClient();
  try {
    const { data: menuItem, error: menuItemError } = await supabase
      .from("menu_items")
      .select("id, capture_method")
      .eq("id", menuItemId)
      .eq("venue_id", venueId)
      .maybeSingle();

    if (menuItemError) throw new Error(menuItemError.message);
    if (!menuItem) return { ok: true } as const;

    const [postsResult, cartItemsResult] = await Promise.all([
      supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("menu_item_id", menuItemId),
      supabase
        .from("cart_items")
        .select("id", { count: "exact", head: true })
        .eq("menu_item_id", menuItemId),
    ]);
    if (postsResult.error || cartItemsResult.error) {
      throw new Error(postsResult.error?.message ?? cartItemsResult.error?.message ?? "Error desconocido");
    }
    if ((postsResult.count ?? 0) > 0 || (cartItemsResult.count ?? 0) > 0) {
      return {
        ok: false,
        error: "No se puede eliminar porque el producto está vinculado a publicaciones o cestas. Desactívalo para conservar el historial.",
      } as const;
    }

    if (menuItem.capture_method === "scout") {
      await removeScoutMedia(supabase, "menu-items", menuItemId);
    }

    const { error: deleteError } = await supabase
      .from("menu_items")
      .delete()
      .eq("id", menuItemId)
      .eq("venue_id", venueId);
    if (deleteError) throw new Error(deleteError.message);

    revalidatePublicVenuePaths(publicPath);
    revalidatePath(`/panel/locales/${venueId}/platos`);
    return { ok: true } as const;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No se pudo eliminar el producto.",
    } as const;
  }
}

export async function toggleMenuItemAvailabilityAction(
  venueId: string,
  menuItemId: string,
  nextAvailability: boolean,
) {
  "use server";

  const supabase = await createAdminMutationClient();
  const publicPath = await getPublicVenuePathContextById(venueId);
  const { data, error } = await supabase
    .from("menu_items")
    .update({
      is_available: nextAvailability,
    })
    .eq("venue_id", venueId)
    .eq("id", menuItemId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to toggle menu item availability: ${error.message}`);
  }
  if (!data) {
    throw new Error("No se ha podido cambiar la disponibilidad del producto.");
  }

  revalidatePublicVenuePaths(publicPath);
  redirect(`/panel/locales/${venueId}/platos`);
}

async function getMenuItemPublicPathContext(
  menuItemId: string,
): Promise<PublicVenuePathContext | null> {
  const supabase = await createAdminDataClient();
  const { data, error } = await supabase
    .from("menu_items")
    .select("venues!inner(slug, cities!inner(slug))")
    .eq("id", menuItemId)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load menu item public path: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return {
    citySlug: data.venues.cities.slug,
    venueSlug: data.venues.slug,
  };
}

export async function toggleMenuItemFeaturedAction(
  menuItemId: string,
  nextFeaturedState: boolean,
) {
  "use server";

  const supabase = await createAdminMutationClient();
  const publicPath = await getMenuItemPublicPathContext(menuItemId);
  const { error } = await supabase
    .from("menu_items")
    .update({
      is_featured: nextFeaturedState,
    })
    .eq("id", menuItemId);

  if (error) {
    throw new Error(`Unable to toggle menu item featured state: ${error.message}`);
  }

  revalidatePublicVenuePaths(publicPath);
  revalidatePath("/panel/destacados");
}

export async function toggleMenuItemHomeFeaturedAction(
  menuItemId: string,
  nextHomeFeaturedState: boolean,
) {
  "use server";

  const supabase = await createAdminMutationClient();
  const publicPath = await getMenuItemPublicPathContext(menuItemId);
  const { error } = await supabase
    .from("menu_items")
    .update({
      is_home_featured: nextHomeFeaturedState,
    })
    .eq("id", menuItemId);

  if (error) {
    throw new Error(
      `Unable to toggle menu item home featured state: ${error.message}`,
    );
  }

  revalidatePublicVenuePaths(publicPath);
  revalidatePath("/panel/destacados");
}

export async function toggleMenuItemPickupMonthHighlightAction(
  menuItemId: string,
  nextPickupMonthHighlightState: boolean,
) {
  "use server";

  const supabase = await createAdminMutationClient();
  const publicPath = await getMenuItemPublicPathContext(menuItemId);
  const { error } = await supabase
    .from("menu_items")
    .update({
      is_pickup_month_highlight: nextPickupMonthHighlightState,
    })
    .eq("id", menuItemId);

  if (error) {
    throw new Error(
      `Unable to toggle menu item pickup month highlight state: ${error.message}`,
    );
  }

  revalidatePublicVenuePaths(publicPath);
  revalidatePath("/panel/destacados");
}

export async function toggleVenueFeaturedAction(
  venueId: string,
  nextFeaturedState: boolean,
) {
  "use server";

  const supabase = await createAdminMutationClient();
  const publicPath = await getPublicVenuePathContextById(venueId);
  const { error } = await supabase
    .from("venues")
    .update({
      is_featured: nextFeaturedState,
    })
    .eq("id", venueId);

  if (error) {
    throw new Error(`Unable to toggle venue featured state: ${error.message}`);
  }

  revalidatePublicVenuePaths(publicPath);
  revalidatePath("/panel/destacados");
}

export async function getAdminMenuItemsByCityId(
  cityId: string,
): Promise<AdminMenuItemListItem[]> {
  const supabase = await createAdminDataClient();
  const baseQuery = supabase
    .from("menu_items")
    .select(
      "id, venue_id, name, category_name, image_url, price_amount, currency, sort_order, is_available, is_featured, is_home_featured, is_pickup_month_highlight, capture_status, venues!inner(name, city_id, cities!inner(id, name))",
    )
    .eq("venues.city_id", cityId)
    .order("is_home_featured", { ascending: false })
    .order("is_pickup_month_highlight", { ascending: false })
    .order("is_featured", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const { data, error } = await baseQuery;

  if (error && isMissingHighlightColumnError(error.message)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("menu_items")
      .select(
        "id, venue_id, name, category_name, image_url, price_amount, currency, sort_order, is_available, capture_status, venues!inner(name, city_id, cities!inner(id, name))",
      )
      .eq("venues.city_id", cityId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (fallbackError) {
      throw new Error(
        `Unable to load admin highlighted menu items: ${fallbackError.message}`,
      );
    }

    return fallbackData.map((item) => ({
      id: item.id,
      name: item.name,
      venueId: item.venue_id,
      venueName: item.venues?.name ?? null,
      cityId: item.venues?.city_id ?? null,
      cityName: item.venues?.cities?.name ?? null,
      categoryName: item.category_name,
      imageUrl: item.image_url,
      priceAmount: item.price_amount,
      currency: item.currency,
      sortOrder: item.sort_order,
      isAvailable: item.is_available,
      isFeatured: false,
      isHomeFeatured: false,
      isPickupMonthHighlight: false,
      captureStatus: item.capture_status === "pending" ? "pending" : "complete",
    }));
  }

  if (error) {
    throw new Error(`Unable to load admin highlighted menu items: ${error.message}`);
  }

  return data.map((item) => ({
    id: item.id,
    name: item.name,
    venueId: item.venue_id,
    venueName: item.venues?.name ?? null,
    cityId: item.venues?.city_id ?? null,
    cityName: item.venues?.cities?.name ?? null,
    categoryName: item.category_name,
    imageUrl: item.image_url,
    priceAmount: item.price_amount,
    currency: item.currency,
    sortOrder: item.sort_order,
    isAvailable: item.is_available,
    isFeatured: item.is_featured,
    isHomeFeatured: item.is_home_featured,
    isPickupMonthHighlight: item.is_pickup_month_highlight,
    captureStatus: item.capture_status === "pending" ? "pending" : "complete",
  }));
}

export async function getAdminHighlightedVenuesByCityId(
  cityId: string,
): Promise<AdminHighlightedVenueListItem[]> {
  const supabase = await createAdminDataClient();
  const { data, error } = await supabase
    .from("venues")
    .select("id, name, slug, cover_url, is_featured, city_id, cities(name)")
    .eq("city_id", cityId)
    .order("is_featured", { ascending: false })
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Unable to load admin highlighted venues: ${error.message}`);
  }

  return data.map((venue) => ({
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    coverUrl: venue.cover_url,
    cityId: venue.city_id,
    cityName: venue.cities?.name ?? null,
    isFeatured: venue.is_featured,
  }));
}

export async function requireAdminVenueContext(venueId: string) {
  const venue = await getAdminVenueContext(venueId);

  if (!venue) {
    notFound();
  }

  return venue;
}
