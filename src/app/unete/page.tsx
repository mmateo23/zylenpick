import type { Metadata } from "next";
import Image from "next/image";
import { ArrowDown } from "lucide-react";

import { JoinForm } from "@/components/join/join-form";
import { SiteShell } from "@/components/layout/site-shell";
import { getSiteMediaAssetMap } from "@/features/site-media/services/site-media-service";
import { getBaseMetadata } from "@/lib/seo";

import styles from "./unete.module.css";

export const metadata: Metadata = getBaseMetadata({
  title: "Para comercios locales",
  description: "Solicita una ficha pública para tu comercio. Muestra tus productos, horarios y ubicación, y compártela con un QR.",
  path: "/unete",
});

export default async function JoinPage() {
  const siteMedia = await getSiteMediaAssetMap();

  return (
    <SiteShell wideContent className={styles.page}>
      <div className={styles.main}>
        <section className={styles.intro} aria-labelledby="join-title">
          <div className={styles.copy}>
            <p className={styles.eyebrow}>Comercio local</p>
            <h1 id="join-title">Tu comercio,<br /><em>fácil de encontrar.</em></h1>
            <p className={styles.lead}>Una ficha pública para mostrar tus productos, horarios y ubicación, y un código QR para compartirla con tus clientes.</p>
            <a className={styles.cta} href="#solicitud">
              <span>Quiero que mi comercio aparezca en Pickyalo</span>
              <ArrowDown size={18} aria-hidden="true" />
            </a>
          </div>
          <figure className={styles.image}>
            <Image src={siteMedia.join_hero.imageUrl} alt="" fill sizes="(max-width: 799px) 92vw, 46vw" priority />
          </figure>
        </section>

        <section id="solicitud" tabIndex={-1} className={styles.formSection} aria-label="Solicitud para aparecer en Pickyalo">
          <aside>
            <h2>Antes de publicar</h2>
            <p>Revisaremos tu solicitud y nos pondremos en contacto contigo. Confirmaremos contigo el contenido de la ficha antes de publicarla.</p>
          </aside>
          <div className={styles.form}><JoinForm /></div>
        </section>
      </div>
    </SiteShell>
  );
}
