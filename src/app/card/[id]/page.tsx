import { notFound } from "next/navigation";
import { businessCatalogue } from "@/features/venues/services/commerce-display";
import { SharedCard } from "@/components/card/shared-card";
import styles from "@/components/card/card.module.css";
import { cardAvailability } from "@/features/card/config";
import { CARD_ID } from "@/features/card/model";
import { readCard } from "@/features/card/service";
import { getNoIndexMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({ title: "Pickya Card", description: "Tarjeta profesional de Pickyalo." });

export default async function SharedCardPage(
  props: { params: Promise<{ id: string }>; searchParams: Promise<{ wallet?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  if (!CARD_ID.test(params.id)) notFound();
  const card = await readCard(params.id);
  if (!card?.active || !card.venueId) notFound();
  const catalog = await businessCatalogue(card.venueId, 6);
  if (!catalog) notFound();
  const availability = cardAvailability();

  return (
    <SharedCard card={card} catalog={catalog}>
      {(availability.apple || availability.google || searchParams.wallet === "unavailable") && (
        <section aria-labelledby="wallet-title">
          <h2 id="wallet-title">Wallet</h2>
          {searchParams.wallet === "unavailable" && (
            <p className={styles.feedback} role="status">Wallet no está disponible en este momento. Puedes volver a intentarlo.</p>
          )}
          {availability.apple && (
            <a className={styles.contactRow} href={`/api/card/issue/${card.id}/apple`}>Añadir a Apple Wallet</a>
          )}
          {availability.google && (
            <a className={styles.contactRow} href={`/api/card/issue/${card.id}/google`}>Añadir a Google Wallet</a>
          )}
        </section>
      )}
    </SharedCard>
  );
}
