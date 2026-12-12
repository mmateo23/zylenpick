import "server-only";

import { randomUUID, sign } from "node:crypto";
import { googleCardConfig } from "./config";
import { cardHref, type PickyaCard } from "./model";
import { cardGoogleLease } from "./service";

type GoogleConfig = NonNullable<ReturnType<typeof googleCardConfig>>;
const walletScope = "https://www.googleapis.com/auth/wallet_object.issuer";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const objectsEndpoint = "https://walletobjects.googleapis.com/walletobjects/v1/genericObject";

function googleJwt(payload: object, key: string) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const message = `${header}.${body}`;
  return `${message}.${sign("RSA-SHA256", Buffer.from(message), key).toString("base64url")}`;
}

function googleObjectId(id: string, config: GoogleConfig) {
  return `${config.issuer}.pickyalo_${id}`;
}

export function googleCardObject(card: PickyaCard, config: GoogleConfig) {
  const localized = (value: string) => ({ defaultValue: { language: "es-ES", value } });
  const cardUrl = new URL(cardHref(card.id), config.origin).href;
  return {
    id: googleObjectId(card.id, config),
    classId: config.classId,
    genericType: "GENERIC_OTHER",
    state: card.active ? "ACTIVE" : "INACTIVE",
    cardTitle: localized(card.organization),
    header: localized(card.active ? card.displayName : "Tarjeta desactivada"),
    subheader: card.active && card.headline ? localized(card.headline) : null,
    hexBackgroundColor: card.color,
    logo: {
      sourceUri: { uri: new URL("/icons/pickyalo-icon-192.png", config.origin).href },
      contentDescription: localized("Pickyalo"),
    },
    barcode: card.active ? { type: "QR_CODE", value: cardUrl } : null,
    textModulesData: card.active && card.phone ? [{ id: "phone", header: "Teléfono", body: card.phone }] : [],
    linksModuleData: {
      uris: card.active ? [{ id: "card", uri: cardUrl, description: "Ver tarjeta y contacto" }] : [],
    },
  };
}

export function googleSaveUrl(id: string, config: GoogleConfig) {
  // The object already exists. Keep the signed payload short and free of contact data.
  const signed = googleJwt({
    iss: config.email, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000),
    origins: [new URL(config.origin).hostname],
    payload: { genericObjects: [{ id: googleObjectId(id, config), classId: config.classId }] },
  }, config.key);
  return `https://pay.google.com/gp/v/save/${signed}`;
}

async function getGoogleAccessToken(config: GoogleConfig) {
  const iat = Math.floor(Date.now() / 1000);
  const assertion = googleJwt({ iss: config.email, scope: walletScope, aud: tokenEndpoint, iat, exp: iat + 3600 }, config.key);
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Google Wallet rechazó las credenciales.");
  const data = await response.json() as { access_token?: unknown };
  if (typeof data.access_token !== "string") throw new Error("Google Wallet no devolvió un token.");
  return data.access_token;
}

async function writeGoogleObject(card: PickyaCard, config: GoogleConfig, accessToken: string) {
  const object = googleCardObject(card, config);
  const objectUrl = `${objectsEndpoint}/${encodeURIComponent(object.id)}`;
  const request = (url: string, method: "POST" | "PATCH") => fetch(url, {
    method,
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify(object),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  let response = await request(objectUrl, "PATCH");
  if (response.status === 404) {
    response = await request(objectsEndpoint, "POST");
    if (response.status === 409) response = await request(objectUrl, "PATCH");
  }
  if (!response.ok) throw new Error("Google Wallet no guardó la tarjeta.");
}

export async function syncGoogleCard(id: string, config: GoogleConfig) {
  let accessToken: string | undefined;
  // If a second edit arrived during a provider request, push the latest revision.
  for (let attempt = 0; attempt < 2; attempt++) {
    const lease = randomUUID();
    const claim = await cardGoogleLease(id, lease, "claim");
    if (claim?.state === "synced") return true;
    if (claim?.state !== "claimed" || !claim.card) return false;
    try {
      accessToken ??= await getGoogleAccessToken(config);
      await writeGoogleObject(claim.card, config, accessToken);
      const finish = await cardGoogleLease(id, lease, "finish", claim.card.revision);
      if (finish?.state === "synced") return true;
      if (finish?.state !== "stale") return false;
    } catch (error) {
      await cardGoogleLease(id, lease, "release").catch(() => undefined);
      throw error;
    }
  }
  return false;
}
