import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminOpeningHoursTable } from "@/components/admin/admin-opening-hours-table";
import { AdminVenueForm } from "@/components/admin/admin-venue-form";
import { AdminVenueManageLink } from "@/components/admin/admin-venue-manage-link";
import { SafeDeleteButton } from "@/components/admin/safe-delete-button";
import {
  deleteVenueAction,
  getAdminCities,
  getAdminVenuePublicHref,
  getAdminVenueById,
  updateVenueAction,
  updateVenueOpeningHoursAction,
} from "@/features/admin/services/venues-admin-service";

type AdminVenueEditPageProps = {
  searchParams?: Promise<{ vista?: string; guardado?: string }>;
  params: Promise<{
    venueId: string;
  }>;
};

export default async function AdminVenueEditPage(props: AdminVenueEditPageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const isHoursView = searchParams?.vista === "horarios";
  const [cities, venue, previewHref] = await Promise.all([
    isHoursView ? Promise.resolve([]) : getAdminCities(),
    getAdminVenueById(params.venueId),
    isHoursView ? Promise.resolve(null) : getAdminVenuePublicHref(params.venueId),
  ]);

  if (!venue) {
    notFound();
  }

  const venuePath = `/panel/locales/${params.venueId}`;
  const venueTasks = [
    { label: "Ficha", href: venuePath, active: !isHoursView },
    { label: "Horario", href: `${venuePath}?vista=horarios`, active: isHoursView },
    { label: "Productos", href: `${venuePath}/platos`, active: false },
    { label: "QR", href: `${venuePath}/qr`, active: false },
  ];
  const taskNavigation = (
    <nav aria-label="Tareas del local" className="glass-panel flex flex-wrap gap-3 rounded-[1.8rem] border border-[color:var(--border)] p-4 shadow-[var(--soft-shadow)] sm:p-6">
      {venueTasks.map(({ label, href, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border border-[#741314]/20 px-5 text-sm font-semibold ${active ? "bg-[#741314] text-[#FFF7E8]" : "text-[#741314]"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );

  if (isHoursView) {
    return (
      <div className="space-y-6">
        {taskNavigation}
        <section className="space-y-5 rounded-2xl border border-[#741314]/15 bg-[#FFF7E8] p-5 sm:p-7">
          <Link href="/panel/locales?vista=horarios" className="inline-flex min-h-11 items-center font-semibold text-[#741314]">← Todos los horarios</Link>
          <h1 className="text-3xl font-bold text-[#741314]">{venue.name}</h1>
          <p className="text-sm text-[#694b3d]">Horario semanal. Uno o dos tramos por día.</p>
          {searchParams?.guardado === "1" ? <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-900">Horario guardado.</p> : null}
          <form action={updateVenueOpeningHoursAction.bind(null, venue.id)} className="space-y-5">
            <AdminOpeningHoursTable initialValue={venue.openingHours} />
            <button className="min-h-12 rounded-full bg-[#741314] px-6 font-bold text-[#FFF7E8]">Guardar horario</button>
          </form>
        </section>
      </div>
    );
  }

  const updateAction = updateVenueAction.bind(null, params.venueId);
  const deleteAction = deleteVenueAction.bind(null, params.venueId);

  return (
    <div className="space-y-6">
      {taskNavigation}
      {venue.captureStatus === "pending" && <Link className="inline-flex min-h-12 items-center font-semibold underline" href={`/panel/scout/revisar/venue/${params.venueId}`}>Revisar fotos en Scout</Link>}
      <AdminVenueManageLink venueId={params.venueId} />

      <AdminVenueForm
        title="Editar local"
        description="Actualiza la información del local sin depender de un panel externo."
        submitLabel="Guardar cambios"
        action={updateAction}
        cities={cities}
        initialValues={venue}
        previewHref={previewHref}
      />
      <SafeDeleteButton
        action={deleteAction}
        entityLabel="este local"
        redirectTo="/panel/locales"
      />
    </div>
  );
}
