import Link from "next/link";
import { notFound } from "next/navigation";
import { CardManager } from "@/components/card/card-manager";
import styles from "@/components/card/card.module.css";
import { getOwnedVenuesForCurrentUser, requireMerchant } from "@/features/auth/services/auth-service";
import { cardAvailability, cardOrigin } from "@/features/card/config";
import { CARD_ID, getCardDestination } from "@/features/card/model";
import { getCardPanel } from "@/features/card/service";
import { getNoIndexMetadata, getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({
  title: "Gestionar Pickya Card",
  description: "Personaliza y comparte tu tarjeta profesional.",
});

export default async function MerchantCardPage(props: { params: Promise<{ venueId: string }> }) {
  const params = await props.params;
  if (!CARD_ID.test(params.venueId)) notFound();
  const merchant = await requireMerchant();
  const venues = await getOwnedVenuesForCurrentUser();
  const venue = venues.find((item) => item.id === params.venueId && item.membershipRole !== "editor");
  if (!venue) notFound();
  const panel = await getCardPanel(merchant.id, venue.id).catch(() => undefined);
  if (panel === null) notFound();
  const site = cardOrigin() ?? getCardDestination(getSiteUrl()) ?? "https://www.pickyalo.com";
  const destination = panel?.website && getCardDestination(panel.website) ||
    (panel?.citySlug ? new URL(`/zonas/${panel.citySlug}/venues/${panel.venueSlug}`, site).href : "");

  return (
    <main className={styles.manager}>
      <header className={styles.header}>
        <Link href="/panel-comercio">← Mis comercios</Link>
        <h1>Pickya Card</h1>
        <p>{venue.name}</p>
      </header>
      {panel ? <CardManager venueId={venue.id} panel={panel} defaultDestination={destination}
        availability={cardAvailability()} />
        : <p role="status">El editor de Pickya Card todavía no está disponible en este entorno.</p>}
    </main>
  );
}
