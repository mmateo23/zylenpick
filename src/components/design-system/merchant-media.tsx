"use client";

import { Avatar as AvatarPrimitive } from "radix-ui";
import { useState } from "react";
import styles from "./merchant.module.css";

// shadcn/ui Avatar, styled for commercial marks. See docs/design-system/commercial.md.
export function MerchantMark({ name, logo }: { name: string; logo?: string | null }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return (
    <AvatarPrimitive.Root data-slot="avatar" aria-hidden="true" className={styles.mark}>
      {logo && <AvatarPrimitive.Image data-slot="avatar-image" src={logo} alt="" />}
      <AvatarPrimitive.Fallback data-slot="avatar-fallback">{initials}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

export function CommercialPhoto({ src, alt = "", priority = false, onFailure }: {
  src: string; alt?: string; priority?: boolean; onFailure?: (src: string) => void;
}) {
  const [failed, setFailed] = useState("");
  if (failed === src) return null;
  // These are already published assets, including merchants' external CDN images.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={styles.photo} alt={alt} src={src} loading={priority ? "eager" : "lazy"}
    decoding="async" onError={() => { setFailed(src); onFailure?.(src); }} />;
}
