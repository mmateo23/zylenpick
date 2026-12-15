import type { ReactNode } from "react";
import { Monitor, Check } from "lucide-react";
import type { ScreenAppearance } from "@/features/screen/appearance";
import { CommercialPhoto } from "@/components/design-system/merchant-media";
import styles from "./screen-waiting.module.css";

export function ScreenWaiting({ variant = "editorial", status, linked = false, images = [], children, preview = false, title }: {
  preview?: boolean;
  title?: string;
  variant?: ScreenAppearance["waitingStyle"];
  status: string;
  linked?: boolean;
  images?: string[];
  children?: ReactNode;
}) {
  return <section className={styles.stage} data-style={variant} data-linked={linked} data-preview={preview} aria-label="Pickya Screen">
    <div className={styles.ambient} aria-hidden="true">
      {variant === "gastronomic" && images.slice(0, 3).map((src, index) =>
        <div key={src} data-frame={index} data-count={images.length}><CommercialPhoto src={src}/></div>)}
    </div>
    <div className={styles.content}>
      <div className={styles.brand}><Monitor aria-hidden="true"/> Pickya Screen</div>
      {title && <h1 className={styles.title}>{title}</h1>}
      {preview && <p className={styles.title}>Vincula tu pantalla</p>}
      {children}
      <p className={styles.status} role="status">{linked ? <Check size={18} aria-hidden="true"/> : <span className={styles.signal} aria-hidden="true"/>}{status}</p>
    </div>
  </section>;
}
