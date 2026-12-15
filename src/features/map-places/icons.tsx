import type { ComponentProps } from "react";
import dynamic from "next/dynamic";
import {
  Accessibility,
  Activity,
  Armchair,
  Baby,
  Bike,
  Blocks,
  CalendarDays,
  Camera,
  CircleDot,
  CircleParking,
  Coffee,
  Droplets,
  Eye,
  Landmark,
  MapPin,
  Palette,
  PersonStanding,
  ShoppingBag,
  Table2,
  Toilet,
  TreePine,
  Utensils,
  Waves,
  type LucideIcon,
} from "lucide-react";

const iconRegistry = {
  Accessibility,
  Activity,
  Armchair,
  Baby,
  Bike,
  Blocks,
  CalendarDays,
  Camera,
  CircleDot,
  CircleParking,
  Coffee,
  Droplets,
  Eye,
  Landmark,
  MapPin,
  Palette,
  PersonStanding,
  ShoppingBag,
  Table2,
  Toilet,
  TreePine,
  Utensils,
  Waves,
} satisfies Record<string, LucideIcon>;

export const mapPlaceIconOptions = Object.keys(iconRegistry).sort();

type MapPlaceIconProps = Omit<ComponentProps<LucideIcon>, "ref"> & {
  name: string;
};

const CatalogIcon = dynamic(() => import("./catalog-icon"), {
  loading: () => <MapPin size={18} aria-hidden />,
});

const curatedBySlug = Object.fromEntries(Object.entries(iconRegistry).map(([name, icon]) => [
  name.replace(/([a-z])([A-Z\d])/g, "$1-$2").toLowerCase(), icon,
]));

export function MapPlaceIcon({ name, ...props }: MapPlaceIconProps) {
  const Icon = Object.hasOwn(iconRegistry, name) ? iconRegistry[name as keyof typeof iconRegistry]
    : Object.hasOwn(curatedBySlug, name) ? curatedBySlug[name] : null;
  return Icon ? <Icon {...props} /> : <CatalogIcon name={name} {...props} />;
}
