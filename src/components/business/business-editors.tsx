"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Check, Pencil, Search, Star, Utensils } from "lucide-react";
import { Button, Badge } from "@/components/design-system";
import { CommercialPhoto } from "@/components/design-system/merchant-media";
import { PriceEditor } from "@/components/manage/price-editor";
import { getPricePresentation } from "@/features/pricing/price-display";
import type { ManageChange, ManagedItem } from "@/features/manage/types";
import { isBusinessScheduleChange, type BusinessScheduleChange } from "@/features/venues/business-schedule";
import { formatOpeningHoursDay, hasOpeningHoursData, openingHourDayOrder, type OpeningHoursDayKey,
  type OpeningHoursDayValue } from "@/features/venues/opening-hours";
import { saveBusinessCatalogue } from "@/features/venues/services/business-actions";
import type { BusinessCatalogue } from "@/features/venues/services/business-catalogue";
import s from "./business.module.css";

const weekdays = {
  mon: "Lunes", tue: "Martes", wed: "Miércoles", thu: "Jueves",
  fri: "Viernes", sat: "Sábado", sun: "Domingo",
};

function useCatalogue(initial: BusinessCatalogue) {
  const [catalogue, setCatalogue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const lock = useRef(false);

  async function save(change: ManageChange | BusinessScheduleChange) {
    if (lock.current) return false;
    lock.current = true;
    setSaving(true);
    setNotice({ text: "Guardando…" });
    try {
      const result = await saveBusinessCatalogue(initial.id, change);
      if (!result.ok) {
        setNotice({ text: result.message, error: true });
        return false;
      }
      setCatalogue(result.venue);
      setNotice({ text: "Cambio guardado." });
      return true;
    } catch {
      setNotice({ text: "No se pudo confirmar el cambio. Recarga para comprobarlo.", error: true });
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return { catalogue, notice, saving, save };
}

function Feedback({ notice }: { notice?: { text: string; error?: boolean } }) {
  return <p className={s.feedback} role={notice?.error ? "alert" : "status"}>{notice?.text}</p>;
}

export function BusinessMenu({ initial }: { initial: BusinessCatalogue }) {
  const { catalogue, saving, notice, save } = useCatalogue(initial);
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState<ManagedItem>();
  const matches = catalogue.items.filter(item => `${item.name} ${item.categoryName ?? ""}`
    .toLocaleLowerCase("es").includes(query.trim().toLocaleLowerCase("es")));
  const available = catalogue.items.filter(item => item.isAvailable).length;

  return <>
    <div className={s.sectionHeading}><h2>Mi carta</h2><Badge tone="neutral" size="sm">{available} disponibles</Badge></div>
    {!catalogue.pricesVisible && <p>Los precios de esta carta están ocultos al público.</p>}
    {catalogue.items.length > 4 && <label className={s.search}><Search size={18} aria-hidden="true"/>
      <input type="search" aria-label="Buscar producto" placeholder="Buscar producto" value={query} onChange={event => setQuery(event.target.value)}/>
    </label>}
    <Feedback notice={notice}/>
    <div className={s.productList}>
      {matches.map(item => <article key={item.id} className={s.menuRow}>
        <div className={s.menuPhoto}>{item.imageUrl ? <CommercialPhoto src={item.imageUrl}/> : <Utensils size={22} aria-hidden="true"/>}</div>
        <div className={s.menuName}><strong>{item.name}</strong>{item.categoryName && <small>{item.categoryName}</small>}</div>
        <div className={s.menuActions}>
          <Button size="sm" variant="secondary" disabled={saving} aria-label={`Editar precio de ${item.name}`}
            onClick={() => setEdit(item)} leftIcon={<Pencil size={14} aria-hidden="true"/>}>{getPricePresentation(item).label}</Button>
          <Button size="sm" variant={item.isAvailable ? "secondary" : "ghost"} disabled={saving}
            aria-label={`${item.isAvailable ? "Marcar agotado" : "Marcar disponible"}: ${item.name}`}
            onClick={() => save({ kind: "availability", itemId: item.id, value: !item.isAvailable })}>
            {item.isAvailable ? "Disponible" : "Agotado"}
          </Button>
          <Button size="sm" variant="ghost" disabled={saving} aria-pressed={item.isFeatured}
            aria-label={`Destacado: ${item.name}`}
            onClick={() => save({ kind: "featured", itemId: item.id, value: !item.isFeatured })}
            leftIcon={<Star size={16} aria-hidden="true" fill={item.isFeatured ? "currentColor" : "none"}/>}>
            {item.isFeatured ? "Destacado" : "Destacar"}
          </Button>
        </div>
      </article>)}
    </div>
    {!matches.length && <p>{catalogue.items.length ? "No hay coincidencias." : "Todavía no hay productos preparados para este comercio."}</p>}
    {edit && <PriceEditor item={edit} disabled={saving} onClose={() => setEdit(undefined)}
      onSave={async (change) => {
        const saved = await save(change);
        if (saved) setEdit(undefined);
        return saved;
      }}/>}
  </>;
}

export function BusinessHours({ initial }: { initial: BusinessCatalogue }) {
  const { catalogue, saving, notice, save } = useCatalogue(initial);
  const [editing, setEditing] = useState<OpeningHoursDayKey>();
  const confirmed = hasOpeningHoursData(catalogue.openingHours);
  const status = !confirmed && catalogue.manualOpenStatus === null ? "Horario por confirmar" :
    catalogue.isOpenNow ? "Abierto ahora" : "Cerrado ahora";
  return <section className={s.hours} aria-labelledby="business-hours">
    <div className={s.sectionHeading}>
      <h2 id="business-hours">Horario</h2><Badge tone={catalogue.isOpenNow ? "success" : "neutral"} size="sm">{status}</Badge>
    </div>
    <div className={s.inlineActions}>
      <Button size="sm" variant="secondary" disabled={saving} onClick={() => save({ kind: "opening", value: !catalogue.isOpenNow })}>
        {catalogue.isOpenNow ? "Cerrar ahora" : "Abrir ahora"}
      </Button>
      {catalogue.manualOpenStatus !== null &&
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => save({ kind: "opening", value: null })}>Usar horario habitual</Button>}
    </div>
    {catalogue.manualOpenStatus !== null && <small>El estado manual seguirá activo hasta que lo cambies.</small>}
    <Feedback notice={notice}/>
    {openingHourDayOrder.map(day => <div className={s.dayRow} key={day}>
      <div className={s.daySummary}>
        <span><strong>{weekdays[day]}</strong><small>{confirmed ? formatOpeningHoursDay(catalogue.openingHours[day]) : "Sin confirmar"}</small></span>
        <Button size="sm" variant="ghost" disabled={saving} aria-expanded={editing === day} aria-label={`Editar horario del ${weekdays[day].toLowerCase()}`}
          onClick={() => setEditing(editing === day ? undefined : day)} leftIcon={<Pencil size={14} aria-hidden="true"/>}>Editar</Button>
      </div>
      {editing === day && <DayEditor day={day} initial={catalogue.openingHours[day]} saving={saving} onSave={async change => {
        if (await save(change)) setEditing(undefined);
      }}/>}
    </div>)}
  </section>;
}

function DayEditor({ day, initial, saving, onSave }: {
  day: OpeningHoursDayKey; initial: OpeningHoursDayValue; saving: boolean;
  onSave: (change: BusinessScheduleChange) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const id = useId();
  const fields = [["firstOpen", "Apertura"], ["firstClose", "Cierre"], ["secondOpen", "Segunda apertura"], ["secondClose", "Segundo cierre"]] as const;
  async function submit(event: FormEvent) {
    event.preventDefault();
    const change = { kind: "schedule", day, value } as const;
    if (!isBusinessScheduleChange(change)) {
      setError("Completa cada tramo con horas válidas. Deja ambos campos del segundo tramo vacíos si abres solo una vez.");
      return;
    }
    setError("");
    await onSave(change);
  }
  return <form className={s.dayForm} onSubmit={submit} aria-label={`Horario del ${weekdays[day].toLowerCase()}`}>
    <label className={s.dayCheck}><input type="checkbox" checked={value.isOpen} disabled={saving}
      onChange={event => setValue({ ...value, isOpen: event.target.checked })}/> Abre este día</label>
    {value.isOpen && <div className={s.timeGrid}>{fields.map(([key, label], index) =>
      <label key={key}>{label}<input type="time" required={index < 2} value={value[key]} disabled={saving}
        aria-describedby={error ? id : undefined} onChange={event => setValue({ ...value, [key]: event.target.value })}/></label>
    )}</div>}
    {error && <p id={id} role="alert">{error}</p>}
    <Button size="sm" type="submit" loading={saving} leftIcon={<Check size={16} aria-hidden="true"/>}>Guardar horario</Button>
  </form>;
}
