export const scoutPhotoLimit = 6;

export function scoutExtraNames(count: number) {
  if (!Number.isInteger(count) || count < 0 || count >= scoutPhotoLimit) {
    throw new Error("Cantidad de fotos no válida.");
  }
  return Array.from({ length: count }, (_, index) => `detalle-${index + 1}.webp`);
}

export const scoutCategories = {
  venue: ["Restaurante", "Bar", "Panadería", "Tienda", "Artesanía"],
  product: ["Entrante", "Principal", "Postre", "Bebida", "Artesanía"],
};
