"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ArrowDownToLine, ExternalLink, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/design-system/button";
import { cn } from "@/lib/utils";
import { walletPlatforms, walletPreview, walletProductNames, type WalletPass, type WalletPlatform } from "@/features/wallet/model";
import { simulatedWalletProviders, type WalletSimulation } from "@/features/wallet/providers/simulated";
import styles from "./wallet-studio.module.css";

const platformNames = { apple: "Apple Wallet", google: "Google Wallet" };

export function WalletStudio({ passes, demo = false, simulateOnly = false }: {
  passes: readonly [WalletPass, ...WalletPass[]]; demo?: boolean; simulateOnly?: boolean;
}) {
  const [selected, setSelected] = useState(0);
  const [platform, setPlatform] = useState<WalletPlatform>("apple");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [issued, setIssued] = useState<Record<string, WalletSimulation>>({});
  const [feedback, setFeedback] = useState("");
  const [qr, setQr] = useState<{ value: string; src: string }>();
  const source = passes[selected];
  const preview = walletPreview({ ...source, headline: drafts[source.id] ?? source.headline }, platform);
  const currentKey = platform + source.id;
  const previous = issued[currentKey];
  const qrValue = preview.qr;

  useEffect(() => {
    if (!qrValue) return;
    let active = true;
    void import("@/features/venues/qr-image").then(({ qrImage }) =>
      qrImage(new URL(qrValue, window.location.origin).href),
    ).then((src) => {
      if (active) setQr({ value: qrValue, src });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [qrValue]);

  function simulate() {
    const baseRevision = previous?.revision ?? source.revision;
    const revision = previous ? String(BigInt(baseRevision) + BigInt(1)) : baseRevision;
    const pass = { ...source, revision, headline: preview.headline.trim() };
    const provider = simulatedWalletProviders[platform];
    const result = previous ? provider.update(pass) : provider.issue(pass);
    setIssued({ ...issued, [currentKey]: result });
    setFeedback(previous ? "Revisión de prueba generada." : "Vista de prueba generada.");
  }

  function download(result: WalletSimulation) {
    const file = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pickyalo-${source.product}-${result.platform}-simulacion.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return <section className={cn(styles.studio, demo && styles.demo)} aria-labelledby="wallet-title">
    <header className={styles.header}>
      <Wallet size={23} aria-hidden="true"/>
      <div>
        <h1 id="wallet-title">Wallet Studio</h1>
        <p>{demo ? "Dos tarjetas, una vista para cada plataforma." : source.organization}</p>
      </div>
      {(demo || simulateOnly) && <span className={styles.badge}>{demo ? "Demo local" : "Demostración"}</span>}
    </header>
    <div className={demo || simulateOnly ? styles.layout : styles.previewOnly}>
      {(demo || simulateOnly) && <div className={styles.controls}>
        {demo && <fieldset className={styles.choices}>
          <legend>Tarjeta</legend>
          {passes.map((pass, index) => <button key={pass.id} type="button" aria-pressed={selected === index}
            onClick={() => { setSelected(index); setFeedback(""); }}>
            <strong>{walletProductNames[pass.product]}</strong>
            <span>{pass.name}</span>
          </button>)}
        </fieldset>}
        {demo && <label className={styles.field}>
          Texto breve
          <input value={drafts[source.id] ?? source.headline} maxLength={64}
            onChange={(event) => setDrafts({ ...drafts, [source.id]: event.target.value })}/>
        </label>}
        <div className={styles.actions}>
          <Button disabled={!source.active} onClick={simulate} leftIcon={previous ? <RefreshCw size={17} aria-hidden="true"/> : undefined}>
            {previous ? "Simular actualización" : "Simular emisión"}
          </Button>
          {previous && <Button variant="secondary" onClick={() => download(previous)}
            leftIcon={<ArrowDownToLine size={17} aria-hidden="true"/>}>Descargar simulación</Button>}
          <p>{source.active ? "La simulación genera un JSON de prueba." : "Publica la tarjeta para probar su emisión."}
            {previous && ` Revisión ${previous.revision}.`}</p>
          <span className={styles.status} role="status">{feedback}</span>
        </div>
      </div>}
      <div className={styles.stage}>
        <fieldset className={styles.platforms}>
          <legend>Vista previa</legend>
          {walletPlatforms.map((choice) => <button key={choice} type="button" aria-pressed={platform === choice}
            onClick={() => { setPlatform(choice); setFeedback(""); }}>{platformNames[choice]}</button>)}
        </fieldset>
        <article className={styles.pass} style={{ backgroundColor: preview.color }} aria-label={platformNames[platform]}>
          <div className={styles.passIdentity}>
            <Image className={platform === "apple" ? styles.appleLogo : styles.googleLogo} src={preview.logo} alt=""
              width={platform === "apple" ? 92 : 36} height={36} unoptimized/>
            <span>{preview.organization}</span>
          </div>
          <div className={styles.passCopy}>
            {platform === "apple" && <span className={styles.passLabel}>{walletProductNames[source.product]}</span>}
            <h2>{preview.title}</h2>
            {preview.headline && <p>{preview.headline}</p>}
          </div>
          {preview.image && <div className={styles.passImage}>
            <Image src={preview.image} alt="" fill sizes="340px" unoptimized/>
          </div>}
          {qrValue && <div className={styles.qr}>
            {qr?.value === qrValue && <Image src={qr.src} width={110} height={110} alt="Código QR de la tarjeta" unoptimized/>}
          </div>}
        </article>
        <p className={styles.note}>Vista orientativa. El dispositivo determina el encuadre y la tipografía.</p>
        {preview.detail.length > 0 && <details className={styles.details}>
          <summary>{platform === "apple" ? "Reverso del pase" : "Detalles del pase"}</summary>
          <ul>{preview.detail.map(({ label, value }) =>
            <li key={label}>{label === "Teléfono" ? <span>{label} · {value}</span> :
              <a href={value}>{label} <ExternalLink size={14} aria-hidden="true"/></a>}</li>)}</ul>
        </details>}
      </div>
    </div>
  </section>;
}
