"use client";

import { Images, LoaderCircle, Star, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import {
  discardExploreUploadAction,
  finalizeExploreUploadAction,
  prepareExploreUploadAction,
} from "@/features/admin/services/explore-admin-service";
import { scoutPhotoLimit } from "@/features/scout/capture-options";
import { processScoutImage } from "@/features/scout/process-scout-image";

type Photo = { url: string; path?: string };

export function AdminMapPlacePhotos({ initialUrls, scopeId, onBusyChange }: {
  initialUrls: string[];
  scopeId: string;
  onBusyChange: (busy: boolean) => void;
}) {
  const fieldId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [photos, setPhotos] = useState<Photo[]>(() =>
    [...new Set(initialUrls.filter(Boolean))].slice(0, scoutPhotoLimit).map((url) => ({ url })),
  );
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  async function add(files: File[]) {
    if (!files.length || busyRef.current) return;
    const available = scoutPhotoLimit - photos.length;
    const selected = files.slice(0, available);
    if (!selected.length) return;
    busyRef.current = true;
    onBusyChange(true);
    setError("");
    const errors: string[] = [];
    try {
      for (const [index, file] of selected.entries()) {
        setProgress(`Subiendo ${index + 1} de ${selected.length}…`);
        let path: string | undefined;
        try {
          if (file.size > 12 * 1024 * 1024) throw new Error("Supera 12 MB.");
          const { cover } = await processScoutImage(file, { preservePanoramaDetail: true });
          const ticket = await prepareExploreUploadAction("photo", cover.type, scopeId);
          if (!ticket.ok) throw new Error(ticket.error);
          path = ticket.path;
          const response = await fetch(ticket.signedUrl, {
            method: "PUT",
            headers: { "Content-Type": cover.type, "x-upsert": "false" },
            body: cover,
          });
          if (!response.ok) throw new Error("Storage rechazó la subida.");
          const validation = await finalizeExploreUploadAction("photo", path);
          if (!validation.ok) throw new Error(validation.error);
          setPhotos((current) => [...current, { url: ticket.publicUrl, path: ticket.path }]);
        } catch (caught) {
          if (path) await discardExploreUploadAction(path);
          errors.push(`${file.name} · ${caught instanceof Error ? caught.message : "No se pudo subir."}`);
        }
      }
    } finally {
      if (files.length > available) errors.push(`Se seleccionaron más de ${scoutPhotoLimit} fotos. Quita alguna para añadir las restantes.`);
      setError(errors.join("\n"));
      setProgress("");
      busyRef.current = false;
      onBusyChange(false);
    }
  }

  return (
    <section aria-labelledby={fieldId} className="space-y-4 rounded-2xl border border-[#741314]/12 bg-[#FFF7E8] p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={fieldId} className="text-lg font-semibold text-[#381932]">Fotos del lugar</h2>
          <p className="mt-1 text-sm text-[#381932]/75">Añade hasta {scoutPhotoLimit} fotos y elige cuál se verá como portada.</p>
        </div>
        <input ref={picker} type="file" multiple hidden
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            void add(files);
          }} />
        <button type="button" onClick={() => picker.current?.click()} disabled={Boolean(progress) || photos.length >= scoutPhotoLimit}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#741314] px-4 text-sm font-bold text-[#FFF7E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#741314] disabled:opacity-60">
          {progress ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Images aria-hidden className="h-4 w-4" />}
          Añadir fotos
        </button>
      </div>
      <input type="hidden" name="coverImageUrl" value={photos[0]?.url ?? ""} />
      {photos.slice(1).map(({ url }) => <input key={url} type="hidden" name="galleryImageUrls" value={url} />)}
      <p role="status" className="text-sm text-[#381932]/75">{progress || `${photos.length} de ${scoutPhotoLimit} fotos`}</p>
      {photos.length > 0 && <ul aria-label="Fotos del lugar" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((photo, index) => <li key={photo.url} className="overflow-hidden rounded-xl border border-[#741314]/15 bg-white">
          <a href={photo.url} target="_blank" rel="noreferrer" aria-label={`Ampliar foto ${index + 1}`} className="block focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#741314]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="" className="aspect-[4/3] w-full object-contain bg-[#F7EAD5]" loading="lazy" decoding="async" />
          </a>
          <div className="flex items-center justify-between">
            {index === 0
              ? <span className="inline-flex items-center gap-1 px-2 text-xs font-bold text-[#741314]"><Star aria-hidden className="h-4 w-4" />Portada</span>
              : <button type="button" disabled={Boolean(progress)} aria-label={`Elegir foto ${index + 1} como portada`}
                  className="min-h-11 px-2 text-left text-xs font-semibold text-[#741314]"
                  onClick={() => setPhotos((current) => [photo, ...current.filter(({ url }) => url !== photo.url)])}>Hacer portada</button>}
            <button type="button" disabled={Boolean(progress)} aria-label={`Quitar foto ${index + 1}`} className="grid h-11 w-11 shrink-0 place-items-center text-[#741314]"
              onClick={() => {
                setPhotos((current) => current.filter(({ url }) => url !== photo.url));
                if (photo.path) void discardExploreUploadAction(photo.path);
              }}><X aria-hidden className="h-4 w-4" /></button>
          </div>
        </li>)}
      </ul>}
      {error && <p role="alert" className="whitespace-pre-line text-sm text-rose-800">{error}</p>}
    </section>
  );
}
