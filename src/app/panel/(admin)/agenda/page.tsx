import Link from "next/link";
import { AdminListToolbar } from "@/components/admin/admin-list-toolbar";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { AdminScoutAgendaUpload } from "@/components/admin/admin-scout-agenda-form";
import { AdminStatusBadge } from "@/components/admin/admin-status-badge";
import { agendaLabels, agendaUnavailable, scoutStatusLabel, type AgendaState } from "@/features/events/agenda-admin";
import type { ScoutRecord } from "@/features/events/scout-import";
import { createAdminDataClient } from "@/features/admin/services/admin-auth";

const pageSize = 25;

export default async function AdminAgendaPage({ searchParams }: {
  searchParams: Promise<{ estado?: string; q?: string; pagina?: string }>;
}) {
  const db = await createAdminDataClient();
  const params = await searchParams;
  const status = params.estado && Object.hasOwn(agendaLabels, params.estado) ? params.estado as AgendaState : "";
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const requestedPage = Number(params.pagina ?? 1);
  const page = Number.isSafeInteger(requestedPage) ? Math.min(10000, Math.max(1, requestedPage)) : 1;
  const request = db.from("agenda_events").select("id,slug,state,scout_record,published_at", { count: "exact" })
    .order("scout_revision_at", { ascending: false }).order("slug")
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (status) request.eq("state", status);
  const safeSearch = search.replace(/[%_\\]/g, "\\$&");
  if (safeSearch) request.ilike("scout_record->>name", `%${safeSearch}%`);
  const { data, error, count } = await request;

  return (
    <section className="space-y-5">
      <AdminPageHeader eyebrow="Contenido" title="Agenda" description="Importa eventos de Scout y comprueba sus fuentes antes de publicarlos."
        action={<Link href="/eventos" className="inline-flex min-h-11 items-center underline underline-offset-4">Ver Agenda pública</Link>} />
      {error ? <p role="alert" className="rounded-2xl bg-[#FFF7E8] p-4">{agendaUnavailable}</p> : <>
        <AdminScoutAgendaUpload />
        <AdminListToolbar initialQuery={search} placeholder="Buscar por nombre" filters={[{
          label: "Estado editorial", param: "estado", value: status,
          options: [{ label: "Todos", value: "" }, ...Object.entries(agendaLabels).map(([value, label]) => ({ value, label }))],
        }]} />
        {data.length ? (
          <ul className="divide-y divide-[#741314]/12 rounded-2xl border border-[#741314]/12 bg-[#FFF7E8] px-4">
            {data.map((row) => {
              const record = row.scout_record as ScoutRecord;
              return <li key={row.id}>
                <Link href={`/panel/agenda/${row.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-3 rounded-lg px-1 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#741314]">
                  <div className="min-w-0">
                    <h2 className="font-semibold">{record.name}</h2>
                    <p className="mt-1 text-sm text-[#24110E]/75">{record.date_start ?? "Fecha pendiente"} · {scoutStatusLabel(record)}</p>
                  </div>
                  <AdminStatusBadge tone={row.state === "published" ? "success" : row.state === "pending" ? "warning" : "neutral"}>
                    {agendaLabels[row.state]}{row.state !== "published" && row.published_at ? " · Versión anterior en Agenda" : ""}
                  </AdminStatusBadge>
                </Link>
              </li>;
            })}
          </ul>
        ) : <p className="rounded-2xl bg-[#FFF7E8] p-4">No hay eventos con estos filtros.</p>}
        <AdminPagination page={page} total={count ?? 0} pageSize={pageSize} searchParams={{ q: search, estado: status }} />
      </>}
    </section>
  );
}
