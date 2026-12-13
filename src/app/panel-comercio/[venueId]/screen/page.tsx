import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ScreenManager } from "@/components/screen/screen-manager";
import styles from "@/components/screen/screen.module.css";
import { getOwnedVenuesForCurrentUser, requireMerchant } from "@/features/auth/services/auth-service";
import { screenVenueId } from "@/features/screen/model";
import { getScreenPanel } from "@/features/screen/service";
import { getNoIndexMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({
  title: "Gestionar Pickya Screen",
  description: "Tu pantalla y su programación.",
});

export default async function MerchantScreenPage(props: { params: Promise<{ venueId: string }> }) {
  const params = await props.params;
  const merchant = await requireMerchant();
  if (!screenVenueId.test(params.venueId)) notFound();

  const venues = await getOwnedVenuesForCurrentUser();
  const venue = venues.find((item) => item.id === params.venueId && item.membershipRole !== "editor");
  if (!venue) notFound();
  const panel = await getScreenPanel(merchant.id, venue.id).catch(() => undefined);
  if (panel === null) notFound();

  return (
    <main className={styles.manager}>
      <header className={styles.managerHeader}>
        <Link className={styles.backLink} href="/panel-comercio">
          <ArrowLeft size={17} aria-hidden="true" />
          Mis comercios
        </Link>
        <h1>Pickya Screen</h1>
        <p>{venue.name}</p>
      </header>
      {panel ? <ScreenManager venueId={venue.id} panel={panel} />
        : <p role="status">Pickya Screen no está disponible en este entorno. Vuelve a intentarlo más tarde.</p>}
    </main>
  );
}
