import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import { ArrowUpRight, MapPin, Phone } from "lucide-react";
import { BentoGrid } from "@/components/design-system/bento-grid";
import { MerchantMark, CommercialPhoto } from "@/components/design-system/merchant-media";
import type { CardCatalogue } from "@/features/venues/services/commerce-display";
import type { PickyaCard } from "@/features/card/model";
import styles from "./shared-card.module.css";

type Product = NonNullable<CardCatalogue>["products"][number];

function SelectionLink({ item, href, lead = false }: { item: Product; href: string; lead?: boolean }) {
  return (
    <a className={lead ? styles.feature : styles.item} href={`${href}#plato-${item.id}`}>
      {item.photo && <div className={styles.media}>
        <CommercialPhoto src={item.photo} priority={lead} />
      </div>}
      <div className={styles.caption}>
        {lead && item.featured && <small>Destacado</small>}
        <h3>{item.name}</h3>
        {item.price && <span>{item.price}</span>}
      </div>
    </a>
  );
}

export function SharedCard({ card, catalog, children, preview = false }: {
  preview?: boolean; card: PickyaCard; catalog: CardCatalogue; children?: ReactNode;
}) {
  const { organization, displayName, phone, headline } = card;
  const [lead, ...others] = catalog?.products ?? [];
  const cover = catalog?.cover !== lead?.photo ? catalog?.cover : null;
  const internal = catalog && new URL(card.destination).pathname === catalog.href;
  const Root = preview ? "div" : "main";
  return (
    <Root className={preview ? styles.mini + " " + styles.page : styles.page} style={{ "--merchant": card.color } as CSSProperties}>
      <BentoGrid className={styles.layout} data-catalog={!!lead}>
        <div className={styles.profile}>
          <header className={styles.pass}>
            {cover && <div className={styles.cover}><CommercialPhoto src={cover} priority /></div>}
            <Image className={styles.signature} src="/logo/LogoNuevo_Letras.svg" width={80} height={17} alt="Pickyalo" />
            <div className={styles.identity}>
              <MerchantMark name={organization} logo={catalog?.logo} />
              {catalog && <span>{catalog.city}</span>}
            </div>
            {preview ? <p className={styles.name}>{organization}</p> : <h1>{organization}</h1>}
            {displayName !== organization && <strong>{displayName}</strong>}
            {headline && <p>{headline}</p>}
            {catalog?.address && <a className={styles.address}
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(catalog.address + ", " + catalog.city)}`}>
              <MapPin size={17} aria-hidden /> <span>{catalog.address}</span>
            </a>}
            <div className={styles.actions}>
              <a className={styles.primary} href={card.destination}>
                {internal ? "Ver el local" : "Visitar web"} <ArrowUpRight size={17} aria-hidden />
              </a>
              {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} aria-label={`Llamar al ${phone}`}>
                <Phone size={16} aria-hidden /> Llamar
              </a>}
            </div>
          </header>
          {children}
        </div>
        {!preview && lead && catalog && <section className={styles.collection} aria-labelledby="selection">
          <div className={styles.heading}>
            <h2 id="selection">La <em>selección</em></h2>
            <a href={`${catalog.href}#seleccion`}>Ver catálogo <ArrowUpRight size={16} aria-hidden /></a>
          </div>
          <SelectionLink item={lead} href={catalog.href} lead />
          {others.length > 0 && <div className={styles.gallery}>
            {others.map(item => <SelectionLink key={item.id} item={item} href={catalog.href} />)}
          </div>}
        </section>}
      </BentoGrid>
    </Root>
  );
}
