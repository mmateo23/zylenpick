import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminMenuItemForm } from "@/components/admin/admin-menu-item-form";
import { SafeDeleteButton } from "@/components/admin/safe-delete-button";
import {
  deleteMenuItemAction,
  getAdminMenuItemById,
  requireAdminVenueContext,
  updateMenuItemAction,
} from "@/features/admin/services/menu-items-admin-service";
import { getAdminVenuePublicHref } from "@/features/admin/services/venues-admin-service";

type AdminMenuItemEditPageProps = {
  params: Promise<{
    venueId: string;
    menuItemId: string;
  }>;
};

export default async function AdminMenuItemEditPage(props: AdminMenuItemEditPageProps) {
  const params = await props.params;
  const [venue, menuItem, venuePreviewHref] = await Promise.all([
    requireAdminVenueContext(params.venueId),
    getAdminMenuItemById(params.venueId, params.menuItemId),
    getAdminVenuePublicHref(params.venueId),
  ]);

  if (!menuItem) {
    notFound();
  }

  const updateAction = updateMenuItemAction.bind(
    null,
    params.venueId,
    params.menuItemId,
  );
  const deleteAction = deleteMenuItemAction.bind(
    null,
    params.venueId,
    params.menuItemId,
  );

  return (
    <div className="space-y-6">
      {menuItem.captureStatus === "pending" && <Link className="inline-flex min-h-12 items-center font-semibold underline" href={`/panel/scout/revisar/product/${params.menuItemId}`}>Revisar fotos en Scout</Link>}
      <AdminMenuItemForm
        title="Editar plato"
        description="Actualiza nombre, precio, visibilidad y destacado del plato desde el panel."
        submitLabel="Guardar cambios"
        action={updateAction}
        venue={venue}
        initialValues={menuItem}
        previewHref={
          venuePreviewHref
            ? `${venuePreviewHref}#plato-${params.menuItemId}`
            : null
        }
      />
      <SafeDeleteButton
        action={deleteAction}
        entityLabel="este plato"
        redirectTo={`/panel/locales/${params.venueId}/platos`}
      />
    </div>
  );
}
