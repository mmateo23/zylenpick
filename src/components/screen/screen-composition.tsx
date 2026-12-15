import type { CSSProperties } from "react";
import { CommercialPhoto } from "@/components/design-system/merchant-media";
import { screenLayout, type ScreenPiece } from "@/features/screen/model";
import styles from "./screen-composition.module.css";

function size(text: string) {
  return text.length > 50 ? "long" : text.length > 24 ? "medium" : "short";
}

export function ScreenComposition({ current, sources, onFailure, preview, palette, brandColor }: {
  current: ScreenPiece;
  sources: ScreenPiece[];
  onFailure?: (src: string) => void;
  preview?: boolean;
  palette?: string;
  brandColor?: string;
}) {
  const { layout, products } = screenLayout(sources, current);
  const companions = layout === "showcase" ? products.slice(1) : [];
  const Heading = preview ? "h3" : "h1";
  const merchant = current.kind === "promotion" ? current.brand : current.merchant;
  const image = (piece: ScreenPiece) => (
    <CommercialPhoto key={piece.imageUrl} priority src={piece.imageUrl} onFailure={onFailure} />
  );

  return (
    <div className={styles.frame}>
      <article className={styles.poster} data-layout={layout} data-companions={companions.length} data-palette={palette} style={palette === "brand" && brandColor ? {"--screen-brand": brandColor} as CSSProperties : undefined} key={current.id}>
        <div className={styles.art}>{image(current)}</div>
        <div className={styles.copy}>
          {merchant && <p className={styles.brand} data-size={size(merchant)}>{merchant}</p>}
          {layout === "promotion" && <p className={styles.kicker}>Promoción</p>}
          {layout === "menu" ? (
            <div className={styles.menu}>
              <Heading>La carta</Heading>
              {products.map(item => (
                <div key={item.id} className={styles.line} data-size={size(item.title)}>
                  <span>{item.title}</span>
                  {item.price && <><i aria-hidden /><b data-long={item.price.length > 12}>{item.price}</b></>}
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.headline}>
              <Heading data-size={size(current.title)}>{current.title}</Heading>
              {current.price && <p className={styles.price} data-long={current.price.length > 12}>{current.price}</p>}
            </div>
          )}
        </div>
        {companions.length > 0 && <div className={styles.strip}>
          {companions.map(item => (
            <div key={item.id} className={styles.pick}>
              {image(item)}
              <div className={styles.label}>
                <p data-size={size(item.title)}>{item.title}</p>
                {item.price && <b data-long={item.price.length > 12}>{item.price}</b>}
              </div>
            </div>
          ))}
        </div>}
      </article>
    </div>
  );
}
