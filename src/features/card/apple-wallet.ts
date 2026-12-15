import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { connect } from "node:http2";
import { walletFromCard } from "@/features/wallet/card";
import { makeAppleWalletPass } from "@/features/wallet/providers/apple";
import { appleCardConfig } from "./config";
import type { PickyaCard } from "./model";
import { appleRegistration } from "./service";

type AppleConfig = NonNullable<ReturnType<typeof appleCardConfig>>;

export function appleCardToken(id: string, config: AppleConfig) {
  return createHmac("sha256", config.authSecret).update(`pickyalo-card:${id.toLowerCase()}`).digest("hex");
}

export function matchesAppleCardToken(id: string, header: string | null, config: AppleConfig) {
  const supplied = header?.match(/^ApplePass ([0-9a-f]{64})$/)?.[1];
  return supplied ? timingSafeEqual(Buffer.from(supplied), Buffer.from(appleCardToken(id, config))) : false;
}

export function makeAppleCard(card: PickyaCard, config: AppleConfig) {
  return makeAppleWalletPass(walletFromCard(card), config, {
    authenticationToken: appleCardToken(card.id, config),
    webServiceURL: config.origin + "/api/card/apple",
  });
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
