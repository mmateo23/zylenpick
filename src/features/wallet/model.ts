export const walletPlatforms = ["apple", "google"] as const;
export type WalletPlatform = (typeof walletPlatforms)[number];
export type WalletProduct = "pass" | "card";

export type WalletPass = {
  id: string;
  revision: string;
  product: WalletProduct;
  organization: string;
  name: string;
  headline: string;
  phone?: string;
  destination: string;
  color: string;
  active: boolean;
  logo: string;
  image?: string;
};

export const walletProductNames = {
  pass: "Pickya Pass",
  card: "Pickya Card",
} satisfies Record<WalletProduct, string>;

export function walletLinkLabel(product: WalletProduct) {
  return product === "pass" ? "Explorar la ciudad" : "Ver tarjeta y contacto";
}

export function walletPassTitle(pass: WalletPass) {
  return pass.active ? pass.name : "Tarjeta desactivada";
}

export function walletPreview(pass: WalletPass, platform: WalletPlatform) {
  return {
    organization: pass.organization,
    title: walletPassTitle(pass),
    headline: pass.active ? pass.headline : "",
    color: pass.color,
    // The existing Apple generic template uses a bundled logo and has no hero strip.
    logo: platform === "apple" ? "/wallet/apple/logo@2x.png" : pass.logo,
    image: platform === "google" && pass.active ? pass.image : undefined,
    qr: pass.active ? pass.destination : null,
    detail: pass.active ? [{ label: walletLinkLabel(pass.product), value: pass.destination },
      ...(pass.phone ? [{ label: "Teléfono", value: pass.phone }] : [])] : [],
  };
}
