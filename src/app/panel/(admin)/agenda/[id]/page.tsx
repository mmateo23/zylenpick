import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminScoutAgendaReview } from "@/components/admin/admin-scout-agenda-form";
import { AdminStatusBadge } from "@/components/admin/admin-status-badge";
import { createAdminDataClient } from "@/features/admin/services/admin-auth";
import { agendaLabels, agendaUnavailable, scoutStatusLabel, scoutReviewNeedsNote, type AgendaDraft } from "@/features/events/agenda-admin";
import type { ScoutRecord } from "@/features/events/scout-import";

export default async function AdminAgendaDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createAdminDataClient();
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) notFound();
  const { data: row, error } = await db.from("agenda_events").select("*").eq("id", id).maybeSingle();
  if (error) return <p role="alert">{agendaUnavailable}</p>;
  if (!row) notFound();
  const record = row.scout_record as ScoutRecord;
  const draft: AgendaDraft = row.editorial_draft ? row.editorial_draft as AgendaDraft : {
    title: record.name, description: record.description ?? "", startsOn: record.date_start ?? "",
    endsOn: record.date_end ?? "", startsAt: record.time_start, endsAt: record.time_end,
    locationLabel: record.location.name ?? "", venueNote: record.location.address, organizer: record.organizer,
  };
  return (
    <section className="space-y-5">
      <Link href="/panel/agenda" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Volver a Agenda</Link>
      <AdminPageHeader eyebrow="Revisión de Agenda" title={record.name} description={record.location.municipality}
        action={row.published_at ? <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={`/eventos/${row.slug}`}>Ver publicación</Link> : undefined} />
      <div className="flex flex-wrap gap-2">
        <AdminStatusBadge>{agendaLabels[row.state]}</AdminStatusBadge>
        <AdminStatusBadge tone={record.status === "verified" ? "success" : "warning"}>{scoutStatusLabel(record)}</AdminStatusBadge>
      </div>
      {row.state !== "published" && row.published_at && <p className="text-sm">La versión anterior sigue visible hasta que publiques esta revisión o la retires.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AdminScoutAgendaReview key={row.revision} id={row.id} revision={row.revision} status={row.state} draft={draft}
          needsNote={scoutReviewNeedsNote(record)} cancelled={record.status === "cancelled"} isPublic={Boolean(row.published_at)} reviewNote={row.review_note} />
        <aside className="min-w-0 space-y-3 rounded-2xl border border-[#741314]/12 bg-[#FFF7E8] p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Fuentes de Scout</h2>
          <ul className="divide-y divide-[#741314]/12">
            {record.sources.map((source, i) => <li className="py-2" key={i}>
              <a className="inline-flex min-h-11 items-center break-words font-semibold text-[#741314] underline" href={source.url} target="_blank" rel="noreferrer">{source.publisher}</a>
              <p className="text-sm">Consultada el <time dateTime={source.accessed}>{source.accessed}</time></p>
            </li>)}
          </ul>
          {record.contradictions.length > 0 && <div className="space-y-2 border-t border-[#741314]/12 pt-3">
            <h3 className="font-semibold">Contradicciones</h3>
            {record.contradictions.map((conflict, i) => <div key={i} className="space-y-1 text-sm">
              <ul className="list-disc space-y-1 pl-5">{conflict.values.map((value, j) => <li key={j}>{value}</li>)}</ul>
              <p className="font-semibold">{conflict.resolution ?? "Sin resolver"}</p>
            </div>)}
          </div>}
          {record.notes && <p className="border-t border-[#741314]/12 pt-3 text-sm">{record.notes}</p>}
        </aside>
      </div>
    </section>
  );
}
