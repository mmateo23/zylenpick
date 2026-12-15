import type { ReactNode } from "react";
import Image from "next/image";
import { MapPin } from "lucide-react";
import styles from "./market-cover.module.css";

export function MarketCover({ title, context, photo, imageAlt, children, mark }: {
  title: string;
  context: string;
  photo?: string | null;
  imageAlt: string;
  children: ReactNode;
  mark?: ReactNode;
}) {
  return <section className={styles.cover} data-photo={Boolean(photo)} aria-labelledby="market-title">
    {photo && <Image className={styles.photo} src={photo} alt={imageAlt} fill priority sizes="(max-width: 760px) 100vw, 1180px"/>}
    <div className={styles.copy}>
      {mark}
      <p className={styles.context}><MapPin size={15} aria-hidden="true"/>{context}</p>
      <h1 id="market-title">{title}</h1>
      {children}
    </div>
  </section>;
}
