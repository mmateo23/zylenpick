import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  getPolygonCenter,
  parsePolygonGeometry,
} from "@/features/map-places/geometry";
import type {
  AdminMapPlace,
  MapPlaceCategory,
  MapPlacePlanRole,
  MapPlaceSource,
  MapPlaceStatus,
} from "@/features/map-places/types";
import { requireAuthorizedAdminSession } from "@/features/admin/services/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { removeScoutMedia } from "@/features/admin/services/scout-storage-cleanup";
import { mapPlaceSlug, saveWithMapPlaceSlug } from "@/features/map-places/publication";
import { scoutExtraNames, scoutPhotoLimit } from "@/features/scout/capture-options";

export type MapPlaceCityOption = {
  id: string;
  name: string;
  slug: string;
};

export type MapPlaceParentOption = {
  id: string;
  cityId: string;
  name: string;
  category: MapPlaceCategory;
};

export type AdminMapPlaceListItem = Pick<
  AdminMapPlace,
  | "id"
  | "slug"
  | "name"
  | "category"
  | "latitude"
  | "longitude"
  | "status"
  | "isActive"
  | "isPlanCandidate"
  | "planRole"
  | "captureMethod"
  | "coverImageUrl"
  | "city"
> & {
  thumbnailImageUrl: string | null;
};

export type AdminMapPlaceListResult = {
  items: AdminMapPlaceListItem[];
  total: number;
  page: number;
  pageSize: number;
};

export type AdminMapPlacesSummary = {
  published: number;
  planCandidates: number;
  incomplete: number;
  pendingScout: number;
};

export type AdminMapPlaceFormValues = {
  id: string;
  cityId: string;
  parentPlaceId: string;
  slug: string;
  name: string;
  description: string;
  coverImageUrl: string;
  galleryImageUrls?: string[];
  markerImageUrl?: string;
  markerImageEnabled?: boolean;
  story: string;
  openingHoursNote: string;
  accessibilityNote: string;
  sourceLabel: string;
  sourceUrl: string;
  planRole: MapPlacePlanRole;
  isPlanCandidate: boolean;
  category: MapPlaceCategory;
  latitude: string;
  longitude: string;
  geometryType: "point" | "polygon";
  geometry: string;
  locationAccuracyM: string;
  amenities: string;
  isAccessible: boolean;
  source: MapPlaceSource;
  sourceNote: string;
  status: MapPlaceStatus;
  isActive: boolean;
  sortOrder: string;
  accessType: "free" | "restricted" | "unknown" | "";
};

const validSources = new Set<MapPlaceSource>([
  "field",
  "municipal",
  "openstreetmap",
  "manual",
]);
const validStatuses = new Set<MapPlaceStatus>(["draft", "review", "published"]);
const validPlanRoles = new Set<MapPlacePlanRole>(["discover", "enjoy", "support"]);
const validGeometryTypes = new Set(["point", "polygon"]);

function isMissingTableError(message: string) {
  const normalized = message.toLowerCase();
  return normalized.includes("map_places") && normalized.includes("schema cache");
}

async function createAdminReadClient(): Promise<SupabaseClient<Database>> {
  await requireAuthorizedAdminSession();
  return isSupabaseAdminConfigured()
    ? createSupabaseAdminClient()
    : createSupabaseServerClient();
}

function parseNumber(value: string, label: string, min: number, max: number) {
  const parsed = Number(value.replace(",", "."));
  if (!value || !Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} debe estar entre ${min} y ${max}.`);
  }
  return parsed;
}

function parseOptionalPositiveNumber(value: string) {
  if (!value) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function validateOptionalUrl(value: string, label: string, allowLocalPath = false) {
  if (!value || (allowLocalPath && /^\/(?![/\\])/.test(value))) return;

  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error();
    }
  } catch {
    throw new Error(`${label} debe ser una URL http(s) válida.`);
  }
}

function normalizeFormData(formData: FormData): AdminMapPlaceFormValues {
  const category = String(formData.get("category") ?? "park") as MapPlaceCategory;
  const source = String(formData.get("source") ?? "field") as MapPlaceSource;
  const intent = formData.get("intent");
  const status = (intent === "publish" ? "published" : intent === "hide" ? "review" : String(formData.get("status") ?? "draft")) as MapPlaceStatus;
  const planRole = String(formData.get("planRole") ?? "support") as MapPlacePlanRole;

  return {
    id: "",
    cityId: String(formData.get("cityId") ?? "").trim(),
    parentPlaceId: String(formData.get("parentPlaceId") ?? "").trim(),
    slug: String(formData.get("slug") ?? "").trim(),
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    coverImageUrl: String(formData.get("coverImageUrl") ?? "").trim(),
    galleryImageUrls: [...new Set(formData.getAll("galleryImageUrls").map((value) => String(value).trim()).filter(Boolean))],
    markerImageUrl: String(formData.get("markerImageUrl") ?? "").trim(),
    markerImageEnabled: formData.get("markerImageEnabled") === "on",
    story: String(formData.get("story") ?? "").trim(),
    openingHoursNote: String(formData.get("openingHoursNote") ?? "").trim(),
    accessibilityNote: String(formData.get("accessibilityNote") ?? "").trim(),
    sourceLabel: String(formData.get("sourceLabel") ?? "").trim(),
    sourceUrl: String(formData.get("sourceUrl") ?? "").trim(),
    planRole,
    isPlanCandidate: formData.get("isPlanCandidate") === "on",
    category,
    latitude: String(formData.get("latitude") ?? "").trim(),
    longitude: String(formData.get("longitude") ?? "").trim(),
    geometryType: String(formData.get("geometryType") ?? "point") as
      | "point"
      | "polygon",
    geometry: String(formData.get("geometry") ?? "").trim(),
    locationAccuracyM: String(formData.get("locationAccuracyM") ?? "").trim(),
    amenities: String(formData.get("amenities") ?? "").trim(),
    isAccessible: formData.get("isAccessible") === "on",
    source,
    sourceNote: String(formData.get("sourceNote") ?? "").trim(),
    status,
    isActive: intent === "publish",
    sortOrder: String(formData.get("sortOrder") ?? "").trim(),
    accessType: String(formData.get("accessType") ?? "") as
      | "free"
      | "restricted"
      | "unknown"
      | "",
  };
}

function validateValues(
  values: AdminMapPlaceFormValues,
  options?: { allowPublishedWithoutCover?: boolean },
) {
  if (!values.name) throw new Error("El nombre del lugar es obligatorio.");
  if (!values.cityId) throw new Error("Selecciona una ciudad.");
  if (!values.category) throw new Error("Selecciona una categoría.");
  if (!validSources.has(values.source)) throw new Error("Fuente no válida.");
  if (!validStatuses.has(values.status)) throw new Error("Estado no válido.");
  if (!validGeometryTypes.has(values.geometryType)) {
    throw new Error("El tipo de geometría no es válido.");
  }

  if (!validPlanRoles.has(values.planRole)) {
    throw new Error("La función del lugar en el plan no es válida.");
  }

  validateOptionalUrl(values.coverImageUrl, "La imagen principal", true);
  if ((values.galleryImageUrls?.length ?? 0) >= scoutPhotoLimit) {
    throw new Error(`El lugar admite hasta ${scoutPhotoLimit} fotos incluida la portada.`);
  }
  for (const url of values.galleryImageUrls ?? []) {
    validateOptionalUrl(url, "La fotografía", true);
  }
  validateOptionalUrl(values.sourceUrl, "El enlace oficial");
  if (values.markerImageEnabled && !values.markerImageUrl) {
    throw new Error("Sube un PNG antes de activar el marcador personalizado.");
  }
  if (values.markerImageUrl) {
    const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prefix = supabase && `${supabase.replace(/\/$/, "")}/storage/v1/object/public/pickyalo-media/explora/`;
    if (!prefix || !values.markerImageUrl.startsWith(prefix) ||
      !/^[\w-]+\/marker\/[\da-f-]{36}\.png$/.test(values.markerImageUrl.slice(prefix.length))) {
      throw new Error("Sube el PNG desde el campo Marcador personalizado.");
    }
  }

  parseNumber(values.latitude, "La latitud", -90, 90);
  parseNumber(values.longitude, "La longitud", -180, 180);

  if (values.geometryType === "polygon") {
    let rawGeometry: unknown;
    try {
      rawGeometry = JSON.parse(values.geometry);
    } catch {
      throw new Error("El área dibujada no tiene un formato válido.");
    }
    if (!parsePolygonGeometry(rawGeometry)) {
      throw new Error("Marca al menos tres puntos válidos para delimitar el área.");
    }
  }

  if (values.status === "published" && values.source === "manual" && !values.sourceNote) {
    throw new Error("Indica cómo se comprobó el punto antes de publicarlo.");
  }
  if (
    values.status === "published" &&
    !values.coverImageUrl &&
    !options?.allowPublishedWithoutCover
  ) {
    throw new Error("Añade una imagen principal antes de publicar el lugar.");
  }
}

function toPayload(values: AdminMapPlaceFormValues, iconName: string) {
  const amenities = values.amenities
    .split(",")
    .map((amenity) => amenity.trim())
    .filter(Boolean);

  const polygon =
    values.geometryType === "polygon"
      ? parsePolygonGeometry(JSON.parse(values.geometry))
      : null;
  const [longitude, latitude] = polygon
    ? getPolygonCenter(polygon)
    : [
        parseNumber(values.longitude, "La longitud", -180, 180),
        parseNumber(values.latitude, "La latitud", -90, 90),
      ];

  return {
    city_id: values.cityId,
    parent_place_id: values.parentPlaceId || null,
    slug: values.slug,
    name: values.name,
    description: values.description || null,
    cover_image_url: values.coverImageUrl || null,
    gallery_image_urls: values.galleryImageUrls?.filter((url) => url !== values.coverImageUrl) ?? [],
    marker_image_url: values.markerImageUrl || null,
    marker_image_enabled: values.markerImageEnabled ?? false,
    story: values.story || null,
    opening_hours_note: values.openingHoursNote || null,
    accessibility_note: values.accessibilityNote || null,
    source_label: values.sourceLabel || null,
    source_url: values.sourceUrl || null,
    plan_role: values.planRole,
    is_plan_candidate: values.isPlanCandidate,
    category: values.category,
    icon_name: iconName,
    geometry_type: values.geometryType,
    geometry: polygon,
    latitude,
    longitude,
    location_accuracy_m: parseOptionalPositiveNumber(values.locationAccuracyM),
    amenities,
    is_accessible: values.isAccessible,
    source: values.source,
    source_note: values.sourceNote || null,
    status: values.status,
    is_active: values.isActive,
    verified_at: values.status === "published" ? new Date().toISOString() : null,
    sort_order: values.sortOrder ? Number(values.sortOrder) : 0,
    access_type: values.accessType || null,
  };
}

async function getCategoryIcon(
  supabase: SupabaseClient<Database>,
  categorySlug: string,
) {
  const { data, error } = await supabase
    .from("map_place_categories")
    .select("icon_name")
    .eq("slug", categorySlug)
    .maybeSingle();

  if (error || !data) throw new Error("La categoría seleccionada no existe.");
  return data.icon_name;
}

async function checkPublicationCity(supabase: SupabaseClient<Database>, values: AdminMapPlaceFormValues) {
  if (!values.isActive) return;
  const { data, error } = await supabase.from("cities").select("id")
    .eq("id", values.cityId).eq("is_active", true).maybeSingle();
  if (error || !data) throw new Error("Selecciona una ciudad activa antes de publicar.");
}

export async function getMapPlaceCities(): Promise<MapPlaceCityOption[]> {
  const supabase = await createAdminReadClient();
  const { data, error } = await supabase
    .from("cities")
    .select("id, name, slug")
    .eq("is_active", true)
    .order("name");
  if (error) throw new Error(`No se pudieron cargar las ciudades: ${error.message}`);
  return data;
}

export async function getMapPlaceParentOptions(): Promise<MapPlaceParentOption[]> {
  const supabase = await createAdminReadClient();
  const { data, error } = await supabase
    .from("map_places")
    .select("id, city_id, name, category")
    .is("parent_place_id", null)
    .order("name");

  if (error) {
    if (isMissingTableError(error.message)) return [];
    throw new Error(`No se pudieron cargar los lugares principales: ${error.message}`);
  }

  return data
    .filter(
      (place): place is typeof place & { name: string; category: string } =>
        Boolean(place.name && place.category),
    )
    .map((place) => ({
    id: place.id,
    cityId: place.city_id,
    name: place.name,
    category: place.category,
  }));
}

async function validateParentPlace(
  supabase: SupabaseClient<Database>,
  values: AdminMapPlaceFormValues,
  currentId?: string,
) {
  if (!values.parentPlaceId) return;
  if (values.parentPlaceId === currentId) {
    throw new Error("Un lugar no puede estar dentro de sí mismo.");
  }

  const { data, error } = await supabase
    .from("map_places")
    .select("city_id, parent_place_id")
    .eq("id", values.parentPlaceId)
    .maybeSingle();

  if (error || !data) throw new Error("El lugar principal seleccionado no existe.");
  if (data.city_id !== values.cityId) {
    throw new Error("El lugar principal debe pertenecer a la misma ciudad.");
  }
  if (data.parent_place_id) {
    throw new Error("Solo se permite un nivel de sublugares para mantener el mapa sencillo.");
  }
}

export async function getAdminMapPlaces({
  query = "",
  status = "",
  category = "",
  page = 1,
  pageSize = 25,
}: {
  query?: string;
  status?: string;
  category?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<AdminMapPlaceListResult> {
  const supabase = await createAdminReadClient();
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * pageSize;
  let placesQuery = supabase
    .from("map_places")
    .select(
      "id, slug, name, category, latitude, longitude, cover_image_url, thumbnail_image_url, plan_role, is_plan_candidate, status, is_active, capture_method, cities!inner(slug, name)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (query.trim()) placesQuery = placesQuery.ilike("name", `%${query.trim()}%`);
  if (category) placesQuery = placesQuery.eq("category", category);
  if (status === "pending") {
    placesQuery = placesQuery.eq("status", "draft").eq("capture_method", "scout");
  } else if (["draft", "review", "published"].includes(status)) {
    placesQuery = placesQuery.eq(
      "status",
      status as "draft" | "review" | "published",
    );
  } else if (status === "inactive") {
    placesQuery = placesQuery.eq("is_active", false);
  }

  const { data, error, count } = await placesQuery;

  if (error) {
    if (isMissingTableError(error.message)) {
      return { items: [], total: 0, page: safePage, pageSize };
    }
    throw new Error(`No se pudieron cargar los lugares: ${error.message}`);
  }

  return {
    items: data.map((place) => ({
      id: place.id,
      slug: place.slug,
      name: place.name,
      category: place.category,
      latitude: place.latitude,
      longitude: place.longitude,
      coverImageUrl: place.cover_image_url,
      thumbnailImageUrl: place.thumbnail_image_url,
      planRole: place.plan_role,
      isPlanCandidate: place.is_plan_candidate,
      status: place.status,
      isActive: place.is_active,
      captureMethod: place.capture_method,
      city: { slug: place.cities.slug, name: place.cities.name },
    })),
    total: count ?? 0,
    page: safePage,
    pageSize,
  };
}

export async function getAdminMapPlacesSummary(): Promise<AdminMapPlacesSummary> {
  const supabase = await createAdminReadClient();
  const [published, planCandidates, incomplete, pendingScout] = await Promise.all([
    supabase
      .from("map_places")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .eq("is_active", true),
    supabase
      .from("map_places")
      .select("id", { count: "exact", head: true })
      .eq("is_plan_candidate", true),
    supabase
      .from("map_places")
      .select("id", { count: "exact", head: true })
      .or("description.is.null,cover_image_url.is.null"),
    supabase
      .from("map_places")
      .select("id", { count: "exact", head: true })
      .eq("status", "draft")
      .eq("capture_method", "scout"),
  ]);
  const error = [published, planCandidates, incomplete, pendingScout].find(
    (result) => result.error,
  )?.error;
  if (error) throw new Error(`No se pudo cargar el resumen de lugares: ${error.message}`);
  return {
    published: published.count ?? 0,
    planCandidates: planCandidates.count ?? 0,
    incomplete: incomplete.count ?? 0,
    pendingScout: pendingScout.count ?? 0,
  };
}

export async function getAdminMapPlaceById(id: string): Promise<(AdminMapPlaceFormValues & { captureMethod: string }) | null> {
  const supabase = await createAdminReadClient();
  const placeColumns = "id, city_id, parent_place_id, slug, name, description, category, geometry_type, geometry, latitude, longitude, location_accuracy_m, amenities, is_accessible, cover_image_url, marker_image_url, marker_image_enabled, story, opening_hours_note, accessibility_note, source_label, source_url, plan_role, is_plan_candidate, source, source_note, status, is_active, sort_order, access_type, capture_method";
  const withGallery = await supabase
    .from("map_places")
    .select(`${placeColumns}, gallery_image_urls` as const)
    .eq("id", id)
    .maybeSingle();
  const { data, error } = withGallery.error?.message.includes("gallery_image_urls")
    ? await supabase.from("map_places").select(placeColumns).eq("id", id).maybeSingle()
    : withGallery;
  if (error) {
    if (isMissingTableError(error.message)) return null;
    throw new Error(`No se pudo cargar el lugar: ${error.message}`);
  }
  if (!data) return null;
  const savedGallery = "gallery_image_urls" in data && Array.isArray(data.gallery_image_urls)
    ? data.gallery_image_urls as string[] : null;
  let galleryImageUrls = savedGallery ?? [];
  if (savedGallery === null && data.capture_method === "scout") {
    const bucket = supabase.storage.from("pickyalo-media");
    const path = `map-places/${data.id}`;
    const { data: files, error: storageError } = await bucket.list(path, { limit: 100 });
    if (storageError) throw new Error("No se pudieron cargar las fotos de esta captura. Vuelve a abrir la ficha.");
    const names = new Set(files.map((file) => file.name));
    galleryImageUrls = scoutExtraNames(scoutPhotoLimit - 1).filter((file) => names.has(file))
      .map((file) => bucket.getPublicUrl(`${path}/${file}`).data.publicUrl);
  }

  return {
    id: data.id,
    cityId: data.city_id,
    captureMethod: data.capture_method,
    parentPlaceId: data.parent_place_id ?? "",
    slug: data.slug ?? "",
    name: data.name ?? "",
    description: data.description ?? "",
    coverImageUrl: data.cover_image_url ?? "",
    galleryImageUrls,
    markerImageUrl: data.marker_image_url ?? "",
    markerImageEnabled: data.marker_image_enabled ?? undefined,
    story: data.story ?? "",
    openingHoursNote: data.opening_hours_note ?? "",
    accessibilityNote: data.accessibility_note ?? "",
    sourceLabel: data.source_label ?? "",
    sourceUrl: data.source_url ?? "",
    planRole: data.plan_role,
    isPlanCandidate: data.is_plan_candidate,
    category: data.category ?? "",
    latitude: data.latitude?.toString() ?? "",
    longitude: data.longitude?.toString() ?? "",
    geometryType:
      data.geometry_type === "polygon" ? "polygon" : "point",
    geometry:
      data.geometry_type === "polygon" && data.geometry
        ? JSON.stringify(data.geometry)
        : "",
    locationAccuracyM: data.location_accuracy_m?.toString() ?? "",
    amenities: (data.amenities ?? []).join(", "),
    isAccessible: data.is_accessible,
    source: data.source,
    sourceNote: data.source_note ?? "",
    status: data.status,
    isActive: data.is_active,
    sortOrder: String(data.sort_order),
    accessType: data.access_type ?? "",
  };
}

export async function getAdminMapPlaceCopyValues(
  id: string,
): Promise<AdminMapPlaceFormValues | null> {
  const sourcePlace = await getAdminMapPlaceById(id);
  if (!sourcePlace) return null;

  const supabase = await createAdminReadClient();
  const baseSlug = `${sourcePlace.slug}-copia`;
  const { data, error } = await supabase
    .from("map_places")
    .select("slug")
    .eq("city_id", sourcePlace.cityId)
    .like("slug", `${baseSlug}%`);

  if (error) {
    throw new Error(`No se pudo preparar la copia: ${error.message}`);
  }

  const usedSlugs = new Set((data ?? []).map((place) => place.slug));
  let copySlug = baseSlug;
  let suffix = 2;

  while (usedSlugs.has(copySlug)) {
    copySlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return {
    ...sourcePlace,
    id: "",
    name: `${sourcePlace.name} (copia)`,
    slug: copySlug,
    status: "draft",
    isActive: false,
    isPlanCandidate: false,
    markerImageEnabled: false,
  };
}

export async function createMapPlaceAction(formData: FormData) {
  "use server";
  const values = normalizeFormData(formData);
  validateValues(values);
  const supabase = await createAdminReadClient();
  await checkPublicationCity(supabase, values);
  const iconName = await getCategoryIcon(supabase, values.category);
  await validateParentPlace(supabase, values);
  const payload: Database["public"]["Tables"]["map_places"]["Insert"] = toPayload(values, iconName);
  const requestedSlug = mapPlaceSlug(values.slug);
  const slug = requestedSlug || mapPlaceSlug(values.name) || "lugar";
  await saveWithMapPlaceSlug(slug, !requestedSlug, (candidate) =>
    supabase.from("map_places").insert({ ...payload, slug: candidate }),
  );
  revalidatePath("/mapa");
  redirect("/panel/lugares");
}

export async function updateMapPlaceAction(id: string, formData: FormData) {
  "use server";
  const values = normalizeFormData(formData);
  const supabase = await createAdminReadClient();
  const { data: currentPlace, error: currentPlaceError } = await supabase
    .from("map_places")
    .select("status, is_active, slug, updated_at, cover_image_url, marker_image_enabled")
    .eq("id", id)
    .maybeSingle();
  if (currentPlaceError || !currentPlace) {
    throw new Error("No se pudo comprobar el estado actual del lugar.");
  }
  const publishing = formData.get("intent") === "publish";
  values.isActive = values.status === "published" && (publishing || currentPlace.is_active);
  validateValues(values, {
    allowPublishedWithoutCover:
      currentPlace.status === "published" && !currentPlace.cover_image_url,
  });
  await checkPublicationCity(supabase, values);
  const iconName = await getCategoryIcon(supabase, values.category);
  await validateParentPlace(supabase, values, id);
  const payload: Database["public"]["Tables"]["map_places"]["Update"] = toPayload(values, iconName);
  if ((values.coverImageUrl || null) !== currentPlace.cover_image_url) payload.thumbnail_image_url = null;
  if (!values.markerImageUrl && currentPlace.marker_image_enabled === null) {
    payload.marker_image_enabled = null;
  }
  const existingSlug = currentPlace.status === "published" ? currentPlace.slug : null;
  const requestedSlug = values.slug === currentPlace.slug ? currentPlace.slug : mapPlaceSlug(values.slug);
  const slug = requestedSlug || existingSlug || mapPlaceSlug(values.name) || "lugar";
  await saveWithMapPlaceSlug(slug, !requestedSlug && !existingSlug, async (candidate) => {
    const result = await supabase.from("map_places").update({ ...payload, slug: candidate })
      .eq("id", id).eq("updated_at", currentPlace.updated_at).select("id").maybeSingle();
    if (!result.error && !result.data) {
      throw new Error("El lugar cambió mientras lo editabas. Recarga la ficha y vuelve a intentarlo.");
    }
    return result;
  });
  revalidatePath("/mapa");
  redirect("/panel/lugares");
}

export async function deleteMapPlaceAction(id: string) {
  "use server";

  const supabase = await createAdminReadClient();
  try {
    const { data: place, error: placeError } = await supabase
      .from("map_places")
      .select("id, capture_method")
      .eq("id", id)
      .maybeSingle();

    if (placeError) throw new Error(placeError.message);
    if (!place) return { ok: true } as const;

    const [childrenResult, routePointsResult] = await Promise.all([
      supabase
        .from("map_places")
        .select("id", { count: "exact", head: true })
        .eq("parent_place_id", id),
      supabase
        .from("explore_route_points")
        .select("id", { count: "exact", head: true })
        .eq("map_place_id", id),
    ]);

    if (childrenResult.error || routePointsResult.error) {
      throw new Error(
        childrenResult.error?.message ?? routePointsResult.error?.message ?? "Error desconocido",
      );
    }
    if ((childrenResult.count ?? 0) > 0) {
      return {
        ok: false,
        error: "No se puede eliminar porque contiene zonas o puntos secundarios. Desvincúlalos primero.",
      } as const;
    }
    if ((routePointsResult.count ?? 0) > 0) {
      return {
        ok: false,
        error: "No se puede eliminar porque forma parte de una ruta de Explora. Retíralo de la ruta primero.",
      } as const;
    }

    if (place.capture_method === "scout") {
      await removeScoutMedia(supabase, "map-places", id);
    }

    const { error: deleteError } = await supabase.from("map_places").delete().eq("id", id);
    if (deleteError) throw new Error(deleteError.message);

    revalidatePath("/panel/lugares");
    revalidatePath("/mapa");
    return { ok: true } as const;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No se pudo eliminar el lugar.",
    } as const;
  }
}
