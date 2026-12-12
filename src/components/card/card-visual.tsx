import Image from "next/image";
import type { CardSettings } from "@/features/card/model";
import styles from "./card.module.css";

export function CardVisual({ organization, card }: {
  organization: string;
  card: Pick<CardSettings, "displayName" | "headline" | "color">;
}) {
  return (
    <div className={styles.cardVisual} style={{ backgroundColor: card.color }}>
      <div className={styles.cardFace}>
        <div className={styles.brandLine}>
          <span>Tarjeta profesional</span>
          {organization !== (card.displayName || organization) && <b>{organization}</b>}
        </div>
        <div className={styles.cardName}>
          <strong>{card.displayName || organization}</strong>
          {card.headline && <span>{card.headline}</span>}
        </div>
      </div>
      <div className={styles.signature}>
        <Image src="/logo/LogoNuevo_Letras.svg" alt="Pickyalo" width={113} height={23} />
      </div>
    </div>
  );
}
