import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminMapPlaceForm } from "@/components/admin/admin-map-place-form";
import { SafeDeleteButton } from "@/components/admin/safe-delete-button";
import {
  deleteMapPlaceAction,
  getAdminMapPlaceById,
  getMapPlaceCities,
  getMapPlaceParentOptions,
  updateMapPlaceAction,
} from "@/features/admin/services/map-places-admin-service";
import { getAdminMapPlaceCategories } from "@/features/admin/services/map-place-categories-admin-service";

type EditMapPlacePageProps = { params: Promise<{ placeId: string }> };

export default async function EditMapPlacePage(props: EditMapPlacePageProps) {
  const params = await props.params;
  const [cities, parentPlaces, categories, place] = await Promise.all([
    getMapPlaceCities(),
    getMapPlaceParentOptions(),
    getAdminMapPlaceCategories(),
    getAdminMapPlaceById(params.placeId),
  ]);
  if (!place) notFound();
  const action = updateMapPlaceAction.bind(null, params.placeId);
  const deleteAction = deleteMapPlaceAction.bind(null, params.placeId);

  return (
    <div className="space-y-6">
      {place.captureMethod === "scout" && place.status === "draft" && <Link className="inline-flex min-h-12 items-center font-semibold underline" href={`/panel/scout/revisar/place/${params.placeId}`}>Revisar fotos en Scout</Link>}
      <AdminMapPlaceForm
        accessToken={process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? ""}
        cities={cities}
        parentPlaces={parentPlaces}
        categories={categories.filter((category) => category.isActive || category.value === place.category)}
        initialValues={place}
        action={action}
        mode="edit"
      />
      <SafeDeleteButton
        action={deleteAction}
        entityLabel="este lugar"
        redirectTo="/panel/lugares"
      />
    </div>
  );
}
