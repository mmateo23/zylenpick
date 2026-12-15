import { AccessState, BusinessBar, BusinessNav } from "@/components/business/business-shell";
import { businessAccess } from "@/features/venues/services/business";
import { ScreenManager } from "@/components/screen/screen-manager";
import styles from "@/components/screen/screen.module.css";
import { cardColors } from "@/features/card/model";
import { getCardPanel } from "@/features/card/service";
import { getScreenPanel } from "@/features/screen/service";
import { getNoIndexMetadata } from "@/lib/seo";
import { isSiteGateEnabled } from "@/lib/site-access";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({ title: "Gestionar Pickya Screen", description: "Gestión del establecimiento." });

export default async function MerchantScreenPage(props: { params: Promise<{ venueId: string }> }) {
  const params = await props.params;
  const access = await businessAccess(params.venueId);
  if (access.state !== "ready") return <AccessState access={access}/>;
  const { venue, actor } = access;
  const [panel, card] = await Promise.all([
    getScreenPanel(actor, venue.id).catch(() => undefined),
    getCardPanel(actor, venue.id).catch(() => null),
  ]);
  const brandColor = cardColors.find(color => color.value === card?.card?.color)?.value;
  if (panel === null) return <AccessState access={{state:"denied"}}/>;

  return <main className={styles.manager}>
    <BusinessBar access={access}/>
    <BusinessNav access={access} current="screen"/>
    <h1 className={styles.title}>Pickya Screen</h1>
    {panel ? <ScreenManager key={venue.id} venueId={venue.id} panel={panel}
      gate={isSiteGateEnabled()} brandColor={brandColor}/>
      : <p role="status">Pickya Screen no está disponible. Comprueba la configuración del servicio o inténtalo más tarde.</p>}
  </main>;
}
