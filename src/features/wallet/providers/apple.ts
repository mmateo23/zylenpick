import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PKPass } from "passkit-generator";
import { walletLinkLabel, walletPassTitle, type WalletPass } from "../model";

export type AppleWalletSigner = {
  origin: string;
  passType: string;
  team: string;
  cert: string;
  key: string;
  wwdr: string;
  passphrase?: string;
};

async function passImages() {
  const dir = join(process.cwd(), "public", "wallet", "apple");
  const filenames = ["icon.png", "icon@2x.png", "icon@3x.png", "logo.png", "logo@2x.png"];
  return Object.fromEntries(await Promise.all(
    filenames.map(async (name) => [name, await readFile(join(dir, name))] as const),
  ));
}

export async function makeAppleWalletPass(
  data: WalletPass,
  config: AppleWalletSigner,
  updates?: { authenticationToken: string; webServiceURL: string },
) {
  const url = new URL(data.destination, config.origin).href;
  const rgb = [1, 3, 5].map((offset) => Number.parseInt(data.color.slice(offset, offset + 2), 16)).join(", ");
  const pass = new PKPass(await passImages(), {
    wwdr: config.wwdr, signerCert: config.cert, signerKey: config.key, signerKeyPassphrase: config.passphrase,
  }, {
    formatVersion: 1,
    description: data.active ? `Tarjeta de ${data.name}` : "Tarjeta desactivada",
    organizationName: data.organization,
    serialNumber: data.id,
    teamIdentifier: config.team,
    passTypeIdentifier: config.passType,
    ...updates,
    backgroundColor: `rgb(${rgb})`,
    foregroundColor: "rgb(255, 247, 232)",
    labelColor: "rgb(253, 227, 173)",
    logoText: data.organization,
    voided: !data.active,
  });
  pass.type = "generic";
  pass.primaryFields.push({ key: "name", label: data.product === "card" ? "PICKYA CARD" : "PICKYA PASS", value: walletPassTitle(data) });
  if (data.active) {
    if (data.headline) pass.secondaryFields.push({ key: "headline", label: "Actividad", value: data.headline });
    if (data.phone) pass.backFields.push({ key: "phone", label: "Teléfono", value: data.phone });
    pass.backFields.push({ key: "website", label: walletLinkLabel(data.product), value: url });
    pass.setBarcodes({ format: "PKBarcodeFormatQR", message: url, messageEncoding: "utf-8" });
  }
  return pass.getAsBuffer();
}
