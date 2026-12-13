export function mapPlaceSlug(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function saveWithMapPlaceSlug(
  base: string,
  automatic: boolean,
  save: (slug: string) => PromiseLike<{ error: { code: string; message: string } | null }>,
) {
  for (let attempt = 1; attempt <= (automatic ? 50 : 1); attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    const { error } = await save(slug);
    if (!error) return;
    if (error.code !== "23505" || !error.message.includes("map_places_city_id_slug_key")) {
      throw new Error(`No se pudo guardar el lugar: ${error.message}`);
    }
  }
  throw new Error("Ya existe un lugar con ese identificador. Elige otro en las opciones avanzadas.");
}
