import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AccessState, BusinessBar, BusinessNav } from "@/components/business/business-shell";
import { WalletStudio } from "@/components/wallet/wallet-studio";
import { CardSetupRequired, getCardPanel } from "@/features/card/service";
import { businessAccess } from "@/features/venues/services/business";
import { walletFromCard } from "@/features/wallet/card";
import { cardAvailability } from "@/features/card/config";
import { getNoIndexMetadata } from "@/lib/seo";
import styles from "@/components/card/card.module.css";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({ title: "Wallet Studio", description: "Vista previa privada de Pickya Card." });

export default async function BusinessWalletStudioPage(props: { params: Promise<{ venueId: string }> }) {
  const params = await props.params;
  const access = await businessAccess(params.venueId);
  if (access.state !== "ready") return <AccessState access={access}/>;
  const panel = await getCardPanel(access.actor, access.venue.id).catch((error: unknown) =>
    error instanceof CardSetupRequired ? "setup" as const : "error" as const);
  if (panel === null) return <AccessState access={{ state: "denied" }}/>;

  const card = typeof panel === "object" ? panel.card : null;
  const pass = card ? walletFromCard(card) : null;
  const availability = cardAvailability();
  return <main className={styles.manager}>
    <BusinessBar access={access}/>
    <BusinessNav access={access} current="wallet"/>
    <Link className={styles.secondary} href={`/panel-comercio/${access.venue.id}/card`}>
      <ArrowLeft size={17} aria-hidden="true"/> Volver a Pickya Card
    </Link>
    {pass ? <WalletStudio passes={[pass]} simulateOnly={!availability.apple && !availability.google}/> : <div>
      <h1 className={styles.title}>Wallet Studio</h1>
      <p role="status">
        {panel === "error" ? "No se pudo consultar la tarjeta." : panel === "setup" ?
          "La configuración de Pickya Card está pendiente." : "Guarda una Pickya Card para abrir su vista previa."}
      </p>
    </div>}
  </main>;
}
