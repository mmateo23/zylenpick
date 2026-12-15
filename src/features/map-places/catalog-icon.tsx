"use client";

import { MapPin, type LucideProps } from "lucide-react";
import { DynamicIcon } from "lucide-react/dynamic";
import { resolveMapPlaceIconName } from "./icon-name";

export default function CatalogIcon({ name, ...props }: LucideProps & { name: string }) {
  const icon = resolveMapPlaceIconName(name);
  return icon ? <DynamicIcon name={icon} fallback={() => <MapPin {...props} />} {...props} />
    : <MapPin {...props} />;
}
