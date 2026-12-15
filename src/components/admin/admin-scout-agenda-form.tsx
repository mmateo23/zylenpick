"use client";

import { useActionState } from "react";
import { reviewScoutEvent, uploadScoutAgenda } from "@/features/events/agenda-actions";
import type { AgendaDraft, AgendaState } from "@/features/events/agenda-admin";

const fieldClass = "mt-1 block min-h-11 w-full rounded-xl border border-[#741314]/25 bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#741314]";
const buttonClass = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#741314] disabled:opacity-60";
const primary = buttonClass + " bg-[#741314] text-[#FFF7E8]";
const secondary = buttonClass + " bg-white text-[#741314] ring-1 ring-inset ring-[#741314]/30";

export function AdminScoutAgendaUpload() {
  const [state, action, pending] = useActionState(uploadScoutAgenda, {});
  const result = state.result;
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-[#741314]/12 bg-[#FFF7E8] p-4">
      <label className="block text-sm font-semibold">Importar lote de Scout
        <input className={fieldClass} type="file" name="file" accept=".json,application/json" required />
      </label>
      <button className={primary} disabled={pending}>{pending ? "Importando…" : "Importar para revisión"}</button>
      {state.error && <p role="alert" className="text-sm text-[#741314]">{state.error}</p>}
      {result && <p role="status" className="text-sm">
        Nuevos {result.inserted} · Actualizados {result.updated} · Sin cambios {result.unchanged} · Versiones anteriores {result.stale} · Retirados {result.withdrawn}
      </p>}
    </form>
  );
}

export function AdminScoutAgendaReview({ id, revision, status, draft, needsNote, cancelled, isPublic, reviewNote }: {
  id: string; revision: number; status: AgendaState; draft: AgendaDraft;
  needsNote: boolean; cancelled: boolean; isPublic: boolean; reviewNote: string | null;
}) {
  const [state, action, pending] = useActionState(reviewScoutEvent, {});
  const fields: { name: keyof AgendaDraft; label: string; type?: string; limit?: number; required?: boolean }[] = [
    { name: "title", label: "Título", limit: 220, required: true },
    { name: "startsOn", label: "Fecha de inicio", type: "date", required: true },
    { name: "endsOn", label: "Fecha de fin", type: "date" },
    { name: "startsAt", label: "Hora de inicio", type: "time" },
    { name: "endsAt", label: "Hora de fin", type: "time" },
    { name: "locationLabel", label: "Lugar", limit: 240, required: true },
    { name: "venueNote", label: "Dirección", limit: 350 },
    { name: "organizer", label: "Organiza", limit: 320 },
  ];
  return (
    <form action={action} className="space-y-4 rounded-2xl border border-[#741314]/12 bg-[#FFF7E8] p-4 sm:p-5">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="revision" value={revision} />
      <h2 className="text-lg font-semibold">Ficha editorial</h2>
      {status === "pending" && !cancelled ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map(({ name, label, type, limit, required }) => (
              <label key={name} className={`text-sm font-semibold ${name === "title" ? "sm:col-span-2" : ""}`}>{label}
                <input className={fieldClass} name={name} type={type ?? "text"} defaultValue={draft[name] ?? ""} maxLength={limit} required={required} />
              </label>
            ))}
          </div>
          <label className="block text-sm font-semibold">Descripción
            <textarea className={fieldClass} name="description" rows={4} maxLength={6000} required defaultValue={draft.description} />
          </label>
          <label className="block text-sm font-semibold">{needsNote ? "Nota de verificación obligatoria" : "Nota interna de revisión"}
            <textarea className={fieldClass} name="note" rows={2} maxLength={2400} required={needsNote} defaultValue={reviewNote ?? ""} />
          </label>
        </>
      ) : (
        <div className="space-y-2 text-sm leading-6">
          <p className="font-semibold">{draft.title}</p>
          <p>{[draft.startsOn, draft.startsAt, draft.locationLabel].filter(Boolean).join(" · ")}</p>
          <p>{draft.description}</p>
          {reviewNote && <p>Nota interna · {reviewNote}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {status === "pending" && !cancelled && <button className={primary} name="intent" value="approve" disabled={pending}>Aprobar</button>}
        {status === "approved" && <button className={primary} name="intent" value="publish" disabled={pending}>Publicar en Agenda</button>}
        {(status === "approved" || (status === "discarded" && !cancelled)) &&
          <button className={secondary} name="intent" value="reopen" disabled={pending}>Volver a revisión</button>}
        {status !== "discarded" && <button className={secondary} name="intent" value="discard" formNoValidate disabled={pending}>
          {isPublic ? "Retirar de Agenda" : "Archivar"}
        </button>}
      </div>
      {pending && <p role="status" className="text-sm">Guardando…</p>}
      {state.error && <p role="alert" className="text-sm text-[#741314]">{state.error}</p>}
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}
