"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { PRICE_DISPLAY_MODES, type PriceDisplayMode } from "@/features/pricing/price-display";
import { parseManagePrice } from "@/features/manage/validation";
import type { ManageChange, ManagedItem } from "@/features/manage/types";
import styles from "./manage-venue-panel.module.css";

const modes: Record<PriceDisplayMode, { label: string; hint: string }> = {
  fixed: { label: "Precio fijo", hint: "El precio exacto" },
  from: { label: "Desde", hint: "Un precio de partida" },
  variable: { label: "Variable", hint: "Según peso, tamaño…" },
  hidden: { label: "Sin precio", hint: "Consultar en el local" },
};

export function PriceEditor({ item, disabled, onSave, onClose }: { item: ManagedItem; disabled: boolean; onSave: (change: ManageChange) => Promise<boolean>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState(item.priceDisplayMode);
  const [amount, setAmount] = useState((item.priceAmount / 100).toFixed(2).replace(".", ","));
  const [text, setText] = useState(item.priceDisplayText ?? "");
  const [error, setError] = useState("");
  const numeric = mode === "fixed" || mode === "from";
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { element?.close(); trigger?.focus(); };
  }, []);
  function step(delta: number) {
    const current = parseManagePrice(amount) ?? item.priceAmount;
    setAmount((Math.min(2147483647, Math.max(0, current + delta)) / 100).toFixed(2).replace(".", ","));
    setError("");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseManagePrice(amount);
    if (numeric && parsed === null) { setError("Escribe un precio válido, con hasta dos decimales."); return; }
    setError("");
    const ok = await onSave({ kind: "price", itemId: item.id, mode, ...(numeric ? { amount: parsed! } : {}), text: text.trim() || null });
    if (!ok) setError("No se ha guardado el precio. Revisa el aviso y vuelve a intentarlo.");
  }
  return <dialog ref={dialog} className={styles.dialog} onCancel={(event) => { event.preventDefault(); if (!disabled) onClose(); }} aria-labelledby="price-title" onClick={(event) => { if (event.target === event.currentTarget && !disabled) onClose(); }}>
    <form onSubmit={submit} className={styles.priceForm}>
      <div className={styles.sheetHandle} aria-hidden="true" />
      <div className={styles.sheetHeading}><div><p className={styles.eyebrow}>A tu precio</p><h2 id="price-title">{item.name}</h2></div><button type="button" aria-label="Cerrar editor de precio" disabled={disabled} className={"pickyalo-light-control " + (styles.close)} onClick={onClose}><X size={22} /></button></div>
      <fieldset className={styles.modes} disabled={disabled}><legend className="sr-only">Cómo se muestra el precio</legend>{PRICE_DISPLAY_MODES.map((value) => <label key={value} data-selected={value === mode}><input type="radio" name="price-mode" value={value} checked={value === mode} onChange={() => { setMode(value); setError(""); }} /><span>{modes[value].label}<small>{modes[value].hint}</small></span></label>)}</fieldset>
      {numeric ? <div className={styles.amountField}><label htmlFor="manage-price-amount">{mode === "from" ? "Precio desde" : "Precio"} ({item.currency})</label><div className={styles.amountControls}><button type="button" disabled={disabled} onClick={() => step(-50)} aria-label="Restar 50 céntimos"><Minus size={24} /></button><input autoComplete="off" id="manage-price-amount" inputMode="decimal" value={amount} disabled={disabled} onChange={(event) => { setAmount(event.target.value); setError(""); }} onFocus={(event) => event.target.select()} aria-invalid={!!error} aria-describedby={error ? "price-error" : undefined} /><button type="button" disabled={disabled} onClick={() => step(50)} aria-label="Sumar 50 céntimos"><Plus size={24} /></button></div></div> : <label className={styles.labelField}>Texto del precio <span>(opcional)</span><input value={text} maxLength={80} disabled={disabled} onChange={(event) => setText(event.target.value)} placeholder={mode === "variable" ? "Ej. Según peso" : "Ej. Consultar en el local"} /><small>{mode === "variable" ? "No hace falta indicar una cantidad." : "No se mostrará ningún importe."}</small></label>}
      {error ? <p id="price-error" role="alert" className={styles.priceError}>{error}</p> : null}
      <button type="submit" disabled={disabled} className={styles.savePrice}>{disabled ? "Guardando…" : "Guardar precio"}<Check size={20} aria-hidden="true" /></button>
    </form>
  </dialog>;
}
