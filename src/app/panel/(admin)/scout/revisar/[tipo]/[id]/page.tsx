import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminMutationClient } from "@/features/admin/services/admin-auth";
import { getAdminMapPlaceCategories } from "@/features/admin/services/map-place-categories-admin-service";
import { scoutCategories, scoutExtraNames, scoutPhotoLimit } from "@/features/scout/capture-options";
import { mapPlaceSlug, saveWithMapPlaceSlug } from "@/features/map-places/publication";

type Params = { tipo: string; id: string };

export default async function ReviewScout(
  props: {
    params: Promise<Params>; searchParams?: Promise<{ guardado?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { tipo, id } = params;
  if (!["place", "venue", "product"].includes(tipo) || !/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const client = await createAdminMutationClient();

  async function loadDraft() {
    if (tipo === "place") {
      const { data, error } = await client.from("map_places").select("name,category,access_type").eq("id", id).eq("capture_method", "scout").eq("status", "draft").maybeSingle();
      if (error) throw new Error("No se pudo leer la captura.");
      return data && { name: data.name, category: data.category, access: data.access_type, href: `/panel/lugares/${id}` };
    }
    if (tipo === "venue") {
      const { data, error } = await client.from("venues").select("name,discovery_category").eq("id", id).eq("capture_method", "scout").eq("capture_status", "pending").maybeSingle();
      if (error) throw new Error("No se pudo leer la captura.");
      return data && { name: data.name, category: data.discovery_category, access: null, href: `/panel/locales/${id}` };
    }
    const { data, error } = await client.from("menu_items").select("name,category_name,venue_id").eq("id", id).eq("capture_method", "scout").eq("capture_status", "pending").maybeSingle();
    if (error) throw new Error("No se pudo leer la captura.");
    return data && { name: data.name, category: data.category_name, access: null, href: `/panel/locales/${data.venue_id}/platos/${id}` };
  }

  const draft = await loadDraft();
  if (!draft) notFound();
  const directory = `${tipo === "place" ? "map-places" : tipo === "venue" ? "venues" : "menu-items"}/${id}`;
  const bucket = client.storage.from("pickyalo-media");
  const { data, error } = await bucket.list(directory, { limit: 100 });
  if (error) throw new Error("No se pudieron cargar las fotos.");
  const photos = ["cover.webp", ...scoutExtraNames(scoutPhotoLimit - 1)].filter(name => data.some(file => file.name === name));
  const options: { value: string; label: string; icon: string | null }[] = tipo === "place" ? (await getAdminMapPlaceCategories()).filter(c => c.isActive).map(c => ({ value: c.value, label: c.label, icon: c.iconName }))
    : scoutCategories[tipo === "venue" ? "venue" : "product"].map(value => ({ value, label: value, icon: null }));
  if (draft.category && !options.some(o => o.value === draft.category)) options.push({ value: draft.category, label: draft.category, icon: null });

  async function save(form: FormData) {
    "use server";
    const db = await createAdminMutationClient();
    const category = String(form.get("category") ?? "") || null;
    const selected = options.find(o => o.value === category);
    if (category && !selected) throw new Error("Categoría no válida.");
    const name = String(form.get("name") ?? "").trim();
    if (name.length > 140) throw new Error("El nombre es demasiado largo.");
    const fields = name ? { name } : {};
    const access = form.get("access");
    const accessType = access === "free" || access === "restricted" ? access : "unknown";
    if (tipo === "place" && form.get("intent") === "publish") {
      if (!name || !category || !selected?.icon) {
        redirect(`/panel/scout/revisar/place/${id}?guardado=incompleto`);
      }
      const { data: place, error } = await db.from("map_places")
        .select("slug, latitude, longitude, cover_image_url, updated_at, cities!inner(is_active)")
        .eq("id", id).eq("capture_method", "scout").eq("status", "draft").maybeSingle();
      if (error || !place) throw new Error("No se pudo comprobar el borrador.");
      if (place.latitude === null || place.longitude === null || !place.cover_image_url || !place.cities.is_active) {
        redirect(`/panel/scout/revisar/place/${id}?guardado=incompleto`);
      }
      await saveWithMapPlaceSlug(place.slug || mapPlaceSlug(name) || "lugar", !place.slug, async (slug) => {
        const result = await db.from("map_places").update({
          name, slug, category, icon_name: selected.icon, access_type: accessType,
          status: "published", is_active: true, verified_at: new Date().toISOString(),
        }).eq("id", id).eq("capture_method", "scout").eq("status", "draft")
          .eq("updated_at", place.updated_at).select("id").maybeSingle();
        if (!result.error && !result.data) throw new Error("El borrador cambió. Vuelve a abrir la captura.");
        return result;
      });
      revalidatePath("/mapa");
      redirect("/panel/lugares");
    }
    const result = tipo === "place"
      ? await db.from("map_places").update({ ...fields, category, ...(category !== draft?.category ? { icon_name: selected?.icon ?? null } : {}), access_type: accessType }).eq("id", id).eq("capture_method", "scout").eq("status", "draft").select("id").single()
      : tipo === "venue"
        ? await db.from("venues").update({ ...fields, discovery_category: category }).eq("id", id).eq("capture_method", "scout").eq("capture_status", "pending").select("id").single()
        : await db.from("menu_items").update({ ...fields, category_name: category }).eq("id", id).eq("capture_method", "scout").eq("capture_status", "pending").select("id").single();
    if (result.error) throw new Error("No se pudo actualizar este borrador.");
    redirect(`/panel/scout/revisar/${tipo}/${id}?guardado=1`);
  }

  const control = "mt-1 block min-h-12 w-full rounded-xl border border-[#741314]/25 bg-white px-3 text-base";
  return <section className="mx-auto max-w-xl space-y-5 rounded-2xl bg-[#fff7e8] p-5 text-[#381932]">
    <h1 className="text-2xl font-bold">Revisar captura</h1>
    <div className="flex snap-x gap-2 overflow-x-auto" aria-label="Fotos de campo">
      {photos.map((name, i) => {
        const url = bucket.getPublicUrl(`${directory}/${name}`).data.publicUrl;
        return <a key={name} href={url} target="_blank" rel="noreferrer" className="shrink-0 snap-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`Ampliar foto ${i + 1} de ${photos.length}`} className="h-36 w-40 rounded-xl object-cover" />
        </a>;
      })}
    </div>
    {searchParams?.guardado === "1" && <p role="status">Cambios guardados en el borrador.</p>}
    {searchParams?.guardado === "incompleto" && <p role="alert">Para publicar, comprueba el nombre, la categoría, la foto y la ubicación en la ficha completa.</p>}
    <form action={save} className="space-y-4">
      <label className="block">Categoría<select name="category" defaultValue={draft.category ?? ""} className={control}>
        <option value="">Por clasificar</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select></label>
      {tipo === "place" && <label className="block">Acceso<select name="access" defaultValue={draft.access ?? "unknown"} className={control}>
        <option value="unknown">Por confirmar</option><option value="free">Libre</option><option value="restricted">Restringido</option>
      </select></label>}
      <label className="block">Nombre, si lo conoces<input name="name" maxLength={140} defaultValue={draft.name ?? ""} className={control} /></label>
      <div className="grid gap-2 sm:flex">
        <button type="submit" className="min-h-12 rounded-xl border border-[#741314]/25 px-4 font-semibold text-[#741314]">Guardar borrador</button>
        {tipo === "place" && <button type="submit" name="intent" value="publish" className="min-h-12 rounded-xl bg-[#741314] px-4 font-semibold text-[#fff7e8]">Publicar en el mapa</button>}
      </div>
    </form>
    <nav className="flex flex-wrap gap-4 font-semibold"><Link className="py-3" href={draft.href}>Ficha completa</Link><Link className="py-3" href="/panel/scout">Volver a Scout</Link></nav>
  </section>;
}
