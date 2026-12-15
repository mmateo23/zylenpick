"use client";

import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button } from "@/components/design-system";
import { retryVenueCardWallets, saveVenueCard } from "@/features/card/actions";
import { cardColors, cardHref, type CardPanelData, type CardSettings } from "@/features/card/model";
import { SharedCard } from "./shared-card";
import type { CardCatalogue } from "@/features/venues/services/commerce-display";
import { getCardDestination } from "@/features/card/model";
import styles from "./card.module.css";

export function CardManager({ venueId, panel, defaultDestination, availability, catalog }: {
  catalog?: CardCatalogue;
  venueId: string;
  panel: CardPanelData;
  defaultDestination: string;
  availability: { apple: boolean; google: boolean };
}) {
  const [saved, setSaved] = useState(panel.card);
  const [form, setForm] = useState<CardSettings>(panel.card ?? {
    displayName: panel.organization.slice(0, 64), headline: "", phone: "",
    destination: defaultDestination, color: "#741314", active: false,
  });
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string; wallet?: boolean }>();
  const [walletPending, setWalletPending] = useState<string[]>(
    panel.card && availability.google && !panel.googleSynced ? ["Google Wallet"] : [],
  );

  function change<K extends keyof CardSettings>(field: K, value: CardSettings[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await saveVenueCard(venueId, saved?.revision ?? "0", form);
      if (!result.ok) {
        setFeedback({ error: true, message: result.message });
        return;
      }
      setSaved(result.card);
      setForm(result.card);
      setWalletPending(result.pending);
      setFeedback({ error: false, message: result.card.active ? catalog ? "Tarjeta compartible guardada." : "Guardada. Comprueba la publicación del local." : "Borrador guardado." });
    } catch {
      setFeedback({ error: true, message: "Comprueba la conexión y recarga para confirmar el estado." });
    } finally {
      setPending(false);
    }
  }

  async function retry() {
    if (pending || !saved) return;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await retryVenueCardWallets(venueId);
      if (result.ok) {
        setWalletPending(result.pending);
        if (result.pending.length === 0) setFeedback({ error: false, message: "Sincronización enviada a Wallet.", wallet: true });
      } else {
        setFeedback({ error: true, message: result.message, wallet: true });
      }
    } catch {
      setFeedback({ error: true, message: "Comprueba la conexión y vuelve a intentar la sincronización.", wallet: true });
    } finally {
      setPending(false);
    }
  }

  const preview = { ...form, id: "", revision: "0", updatedAt: "", organization: panel.organization,
    destination: getCardDestination(form.destination) || getCardDestination(defaultDestination) || "https://www.pickyalo.com" };
  return (
    <div className={styles.editor}>
      <section className={styles.preview} aria-labelledby="card-preview-title">
        <div className={styles.headingRow}>
            <h2 id="card-preview-title">Vista previa</h2>
          <Badge size="sm" tone={saved?.active && catalog ? "success" : "neutral"}>
            {saved?.active ? catalog ? "Publicada" : "Sin visibilidad" : "Borrador"}
          </Badge>
        </div>
        <div ref={el => { if (el) el.inert = true; }}><SharedCard preview card={preview} catalog={catalog ?? null}/></div>
        {!catalog && <p role="status">{catalog === null ? "El local debe estar publicado para mostrar la tarjeta." : "No se pudo confirmar la visibilidad de la ficha."}</p>}
        {saved?.active && catalog && (
          <Link className={styles.secondary} href={cardHref(saved.id)}>
            Abrir tarjeta compartible <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        )}
      </section>

      <form className={styles.form} onSubmit={submit} aria-labelledby="card-form-title">
        <h2 id="card-form-title">Personalizar tarjeta</h2>
        <fieldset className={styles.fields} disabled={pending}>
          <label className={styles.field}>Nombre público
            <input maxLength={64} required value={form.displayName} onChange={(event) => change("displayName", event.target.value)} />
          </label>
          <label className={styles.field}>Cargo o actividad
            <input maxLength={64} value={form.headline} onChange={(event) => change("headline", event.target.value)} />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Teléfono público <small>Opcional</small></span>
            <input type="tel" inputMode="tel" maxLength={30} value={form.phone} onChange={(event) => change("phone", event.target.value)} />
          </label>
          <label className={styles.field}>Enlace del comercio
            <input type="url" required maxLength={2048} value={form.destination} onChange={(event) => change("destination", event.target.value)} />
          </label>
          <fieldset className={styles.colors}>
            <legend>Color de la tarjeta</legend>
            <div className={styles.swatches}>
              {cardColors.map((option) => (
                <label key={option.value}>
                  <input type="radio" name="color" checked={form.color === option.value}
                    onChange={() => change("color", option.value)} />
                  <span className={styles.swatch} style={{ backgroundColor: option.value }} aria-hidden="true" />
                  {option.label}
                  <Check className={styles.colorCheck} size={14} aria-hidden="true" />
                </label>
              ))}
            </div>
          </fieldset>
          <label className={styles.publish}>
            <input type="checkbox" checked={form.active} onChange={(event) => change("active", event.target.checked)} />
            Publicar tarjeta al guardar
          </label>
        </fieldset>
        <div className={styles.formFooter}>
          <Button type="submit" className={styles.save} disabled={pending} aria-busy={pending}>
            {pending ? "Procesando…" : "Guardar tarjeta"}
          </Button>
          {feedback && !feedback.wallet && (
            <p className={styles.feedback} data-error={feedback.error} role={feedback.error ? "alert" : "status"}>
              {feedback.message}
            </p>
          )}
        </div>
      </form>

      {(availability.apple || availability.google) && <section className={styles.wallet} aria-labelledby="card-wallet-title">
        <h2 id="card-wallet-title">Wallet</h2>
        <dl className={styles.walletState}>
          <div>
            <dt>Apple Wallet</dt>
            <dd data-ready={availability.apple}>{availability.apple ? "Configurado" : "Por configurar"}</dd>
          </div>
          <div>
            <dt>Google Wallet</dt>
            <dd data-ready={availability.google}>{availability.google ? "Configurado" : "Por configurar"}</dd>
          </div>
        </dl>
        {walletPending.length > 0 && <p role="status">Actualización pendiente en {walletPending.join(" y ")}.</p>}
        {feedback?.wallet && (
          <p className={styles.feedback} data-error={feedback.error} role={feedback.error ? "alert" : "status"}>
            {feedback.message}
          </p>
        )}
        {saved && (availability.apple || availability.google) && (
          <Button variant="secondary" className={styles.sync} onClick={() => void retry()} disabled={pending}>
            Sincronizar Wallet
          </Button>
        )}
      </section>}
    </div>
  );
}
