import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect } from "node:http2";
import { join } from "node:path";
import { PKPass } from "passkit-generator";
import { appleCardConfig } from "./config";
import { cardHref, type PickyaCard } from "./model";
import { appleRegistration } from "./service";

type AppleConfig = NonNullable<ReturnType<typeof appleCardConfig>>;

export function appleCardToken(id: string, config: AppleConfig) {
  return createHmac("sha256", config.authSecret).update(`pickyalo-card:${id.toLowerCase()}`).digest("hex");
}

export function matchesAppleCardToken(id: string, header: string | null, config: AppleConfig) {
  const supplied = header?.match(/^ApplePass ([0-9a-f]{64})$/)?.[1];
  return supplied ? timingSafeEqual(Buffer.from(supplied), Buffer.from(appleCardToken(id, config))) : false;
}

async function passImages() {
  const dir = join(process.cwd(), "public", "wallet", "apple");
  const [icon, icon2, icon3, logo, logo2] = await Promise.all([
    readFile(join(dir, "icon.png")),
    readFile(join(dir, "icon@2x.png")),
    readFile(join(dir, "icon@3x.png")),
    readFile(join(dir, "logo.png")),
    readFile(join(dir, "logo@2x.png")),
  ]);
  return { "icon.png": icon, "icon@2x.png": icon2, "icon@3x.png": icon3, "logo.png": logo, "logo@2x.png": logo2 };
}

export async function makeAppleCard(card: PickyaCard, config: AppleConfig) {
  const url = new URL(cardHref(card.id), config.origin).href;
  const rgb = [1, 3, 5].map((offset) => Number.parseInt(card.color.slice(offset, offset + 2), 16)).join(", ");
  const pass = new PKPass(await passImages(), {
    wwdr: config.wwdr, signerCert: config.cert, signerKey: config.key, signerKeyPassphrase: config.passphrase,
  }, {
    formatVersion: 1,
    description: card.active ? `Tarjeta de ${card.displayName}` : "Tarjeta desactivada",
    organizationName: card.organization,
    serialNumber: card.id,
    teamIdentifier: config.team,
    passTypeIdentifier: config.passType,
    authenticationToken: appleCardToken(card.id, config),
    webServiceURL: `${config.origin}/api/card/apple`,
    backgroundColor: `rgb(${rgb})`,
    foregroundColor: "rgb(255, 247, 232)",
    labelColor: "rgb(253, 227, 173)",
    logoText: card.organization,
    voided: !card.active,
  });
  pass.type = "generic";
  pass.primaryFields.push({ key: "name", label: "PICKYA CARD", value: card.active ? card.displayName : "Tarjeta desactivada" });
  if (card.active) {
    if (card.headline) pass.secondaryFields.push({ key: "headline", label: "Actividad", value: card.headline });
    if (card.phone) pass.backFields.push({ key: "phone", label: "Teléfono", value: card.phone });
    pass.backFields.push({ key: "website", label: "Ver tarjeta y contacto", value: url });
    pass.setBarcodes({ format: "PKBarcodeFormatQR", message: url, messageEncoding: "utf-8" });
  }
  return pass.getAsBuffer();
}

export function appleCardResponse(pass: Buffer) {
  return new Response(new Uint8Array(pass), { headers: {
    "Content-Type": "application/vnd.apple.pkpass",
    "Content-Disposition": 'attachment; filename="pickyalo.pkpass"',
    "Cache-Control": "private, no-store",
  } });
}

export async function notifyAppleCard(id: string, config: AppleConfig) {
  const registered = await appleRegistration("tokens", id);
  if (!Array.isArray(registered) || registered.length === 0) return true;
  const tokens = registered.filter((token): token is string =>
    typeof token === "string" && /^[0-9a-f]{32,512}$/.test(token));
  const session = connect("https://api.push.apple.com", { cert: config.cert, key: config.key, passphrase: config.passphrase });
  session.on("error", () => session.destroy());
  session.setTimeout(8000, () => session.destroy());

  async function notify(token: string) {
    const result = await new Promise<{ status: number; reason: string }>((resolve, reject) => {
      const request = session.request({
        ":method": "POST", ":path": `/3/device/${token}`,
        "apns-topic": config.passType, "apns-expiration": "0", "content-type": "application/json",
      });
      request.setTimeout(6000, () => request.destroy(new Error("Tiempo de espera de Apple Wallet agotado.")));
      let status = 0;
      let body = "";
      request.on("response", (headers) => { status = Number(headers[":status"]); });
      request.on("data", (chunk: Buffer) => { if (body.length < 4096) body += chunk.toString(); });
      request.on("error", reject);
      request.on("end", () => {
        let reason = "";
        try { reason = JSON.parse(body)?.reason ?? ""; } catch { /* An empty body is normal. */ }
        resolve({ status, reason });
      });
      request.end("{}");
    });
    if (result.status === 200) return true;
    if (result.status === 410 || result.reason === "BadDeviceToken") {
      await appleRegistration("invalid_token", id, null, token);
      return true;
    }
    return false;
  }

  let delivered = true;
  try {
    for (let offset = 0; offset < tokens.length; offset += 12) {
      const batch = await Promise.allSettled(tokens.slice(offset, offset + 12).map(notify));
      if (batch.some((result) => result.status !== "fulfilled" || !result.value)) delivered = false;
      if (session.destroyed) return false;
    }
    return delivered;
  } finally {
    session.close();
  }
}
