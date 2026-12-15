"use client";
import { useEffect, useState } from "react";
import { Check, Copy, Download, Share2, ExternalLink } from "lucide-react";
import { qrImage } from "@/features/venues/qr-image";
import { CommercialPhoto } from "@/components/design-system/merchant-media";
import s from "./business.module.css";

export function LinkTools({ url, name }: { url: string; name: string }) {
  const [png, setPng] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [share, setShare] = useState(false);
  useEffect(() => {
    let current = true;
    setShare(typeof navigator.share === "function");
    qrImage(url).then(data => { if (current) setPng(data); })
      .catch(() => { if (current) setMessage("No se pudo generar el QR. Recarga la página."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [url]);

  async function send() {
    try {
      if (share) {
        const file = png && new File([Uint8Array.from(atob(png.split(",")[1]), c => c.charCodeAt(0))], "pickya-link.png", { type: "image/png" });
        const files = file && navigator.canShare?.({ files: [file] }) ? [file] : undefined;
        await navigator.share({ title: name, url, ...(files ? { files } : {}) });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage("Enlace copiado");
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setMessage("Selecciona la dirección para copiarla manualmente.");
    }
  }

  return <section className={s.qr}>
    <div>{png ? <CommercialPhoto src={png} alt={`Código QR de ${name}`} priority/> :
      loading && <p role="status">Preparando el QR…</p>}</div>
    <div><h3>Tu enlace público</h3><p>{url}</p>
      <a className={s.primary} href={url} target="_blank" rel="noreferrer">Ver Pickya Link <ExternalLink size={17} /></a>
      {png && <a download="pickya-link.png" href={png}><Download size={18} /> Descargar QR</a>}
      <button onClick={send}>{share ? <Share2 size={18}/> : message === "Enlace copiado" ? <Check size={18}/> : <Copy size={18}/>}
        {share ? "Compartir" : "Copiar enlace"}</button>
      <p role="status">{message}</p>
    </div>
  </section>;
}
