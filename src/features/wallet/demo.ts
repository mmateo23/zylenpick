import { pilotCity } from "@/features/cities/identity";
import type { WalletPass } from "./model";

const shared = { revision: "1", organization: "Pickyalo", active: true };
const city = "/zonas/" + pilotCity.slug;

export const walletDemos: readonly WalletPass[] = [
  {
    ...shared,
    id: "00000000-0000-4000-8000-000000000101",
    product: "pass",
    name: "Pickyalo " + pilotCity.name,
    headline: "Sabores, cultura y planes locales",
    destination: city,
    color: "#741314",
    logo: "/icons/pickyalo-icon-192.png",
    image: "/home/zonas/optimized/talavera-poster-local.webp",
  },
  {
    ...shared,
    id: "00000000-0000-4000-8000-000000000102",
    product: "card",
    organization: "La Comida de los Dados",
    name: "La Comida de los Dados",
    headline: "Comida casera",
    destination: city + "/venues/la-comida-de-los-dados",
    color: "#24110E",
    logo: "/wallet/demo/dados-logo.webp",
    image: "/wallet/demo/dados-fachada.webp",
  },
];

export function walletDemoEnabled() {
  return process.env.NODE_ENV === "development" && process.env.PICKYA_WALLET_DEMO === "true";
}
