import "server-only";

import { sign } from "node:crypto";
import { walletImagePath } from "../assets";
import { walletLinkLabel, walletPassTitle, type WalletPass } from "../model";

export type GoogleWalletSigner = { origin: string; issuer: string; classId: string; email: string; key: string };
const walletScope = "https://www.googleapis.com/auth/wallet_object.issuer";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const objectsEndpoint = "https://walletobjects.googleapis.com/walletobjects/v1/genericObject";
const localized = (value: string) => ({ defaultValue: { language: "es-ES", value } });

function googleJwt(payload: object, key: string) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const message = `${header}.${body}`;
  return `${message}.${sign("RSA-SHA256", Buffer.from(message), key).toString("base64url")}`;
}

export function googleWalletObjectId(id: string, config: GoogleWalletSigner) {
  // Preserve the deployed Card object ID format. Both products use globally unique UUIDs.
  return `${config.issuer}.pickyalo_${id}`;
}

function imageResource(path: string, description: string, origin: string) {
  return { sourceUri: { uri: new URL(path, origin).href }, contentDescription: localized(description) };
}

export function googleWalletObject(pass: WalletPass, config: GoogleWalletSigner) {
  const url = new URL(pass.destination, config.origin).href;
  const logo = walletImagePath(pass.logo) ?? "/icons/pickyalo-icon-192.png";
  const image = walletImagePath(pass.image);
  return {
    id: googleWalletObjectId(pass.id, config),
    classId: config.classId,
    genericType: "GENERIC_OTHER",
    state: pass.active ? "ACTIVE" : "INACTIVE",
    cardTitle: localized(pass.organization),
    header: localized(walletPassTitle(pass)),
    subheader: pass.active && pass.headline ? localized(pass.headline) : null,
    hexBackgroundColor: pass.color,
    logo: imageResource(logo, pass.organization, config.origin),
    // Send an explicit null when a formerly public photograph is removed.
    heroImage: pass.active && image ? imageResource(image, pass.name, config.origin) : null,
    barcode: pass.active ? { type: "QR_CODE", value: url } : null,
    textModulesData: pass.active && pass.phone ? [{ id: "phone", header: "Teléfono", body: pass.phone }] : [],
    linksModuleData: {
      uris: pass.active ? [{ id: "card", uri: url, description: walletLinkLabel(pass.product) }] : [],
    },
  };
}

export function googleWalletSaveUrl(id: string, config: GoogleWalletSigner) {
  const signed = googleJwt({
    iss: config.email, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000),
    origins: [new URL(config.origin).hostname],
    payload: { genericObjects: [{ id: googleWalletObjectId(id, config), classId: config.classId }] },
  }, config.key);
  return `https://pay.google.com/gp/v/save/${signed}`;
}

export async function getGoogleWalletAccessToken(config: GoogleWalletSigner) {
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

export async function writeGoogleWalletObject(
  object: ReturnType<typeof googleWalletObject>,
  accessToken: string,
) {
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
