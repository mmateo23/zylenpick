import Link from "next/link";
import { AccessState, BusinessBar, BusinessNav } from "@/components/business/business-shell";
import { businessAccess } from "@/features/venues/services/business";
import { CardManager } from "@/components/card/card-manager";
import styles from "@/components/card/card.module.css";
import { CardSetupRequired, getCardPanel } from "@/features/card/service";
import { getNoIndexMetadata, getSiteUrl } from "@/lib/seo";
import { businessCatalogue } from "@/features/venues/services/commerce-display";
import { cardAvailability, cardOrigin } from "@/features/card/config";
import { getCardDestination } from "@/features/card/model";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({ title: "Gestionar Pickya Card", description: "Gestión del establecimiento." });

export default async function MerchantCardPage(props: { params: Promise<{ venueId: string }> }) {
  const params = await props.params;
  const access = await businessAccess(params.venueId);
  if (access.state !== "ready") return <AccessState access={access}/>;
  const { venue, actor } = access;
  const [panel, catalog] = await Promise.all([
    getCardPanel(actor, venue.id).catch((error: unknown) => error instanceof CardSetupRequired ? "setup" as const : undefined),
    businessCatalogue(venue.id, 6).catch(() => undefined),
  ]);
  if (panel === "setup") return <main className={styles.manager}><BusinessBar access={access}/><h1 className={styles.title}>Pickya Card</h1><p role="status">Configuración pendiente. El editor todavía no está habilitado.</p></main>;
  const site = cardOrigin() ?? getCardDestination(getSiteUrl()) ?? "https://www.pickyalo.com";
  const destination = panel?.website && getCardDestination(panel.website) ||
    (panel?.citySlug ? new URL(`/zonas/${panel.citySlug}/venues/${panel.venueSlug}`, site).href : "");
  if (panel === null) return <AccessState access={{state:"denied"}}/>;

  return <main className={styles.manager}>
    <BusinessBar access={access}/>
    <BusinessNav access={access} current="card"/>
    <h1 className={styles.title}>Pickya Card</h1>
    {panel?.card && <Link className={styles.secondary} href={`/panel-comercio/${venue.id}/card/wallet`}>
      Abrir Wallet Studio
    </Link>}
    {panel ? <CardManager key={venue.id} venueId={venue.id} panel={panel}
      catalog={catalog} defaultDestination={destination} availability={cardAvailability()}/>
      : <p role="status">Pickya Card no está disponible. Comprueba la configuración del servicio o inténtalo más tarde.</p>}
  </main>;
}
