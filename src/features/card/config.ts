import "server-only";

function pem(value: string | undefined) {
  return value?.replace(/\\n/g, "\n");
}

export function cardOrigin() {
  const value = process.env.PICKYA_CARD_PUBLIC_ORIGIN;
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" &&
      !url.search && !url.hash ? url.origin : null;
  } catch {
    return null;
  }
}

export function appleCardConfig() {
  const origin = cardOrigin();
  const passType = process.env.PICKYA_CARD_APPLE_PASS_TYPE_ID;
  const team = process.env.PICKYA_CARD_APPLE_TEAM_ID;
  const cert = pem(process.env.PICKYA_CARD_APPLE_SIGNER_CERT);
  const key = pem(process.env.PICKYA_CARD_APPLE_SIGNER_KEY);
  const wwdr = pem(process.env.PICKYA_CARD_APPLE_WWDR);
  const authSecret = process.env.PICKYA_CARD_APPLE_AUTH_SECRET;
  if (!origin || !passType?.startsWith("pass.") || !team || !cert || !key || !wwdr || !authSecret || authSecret.length < 32) return null;
  return { origin, passType, team, cert, key, wwdr, authSecret, passphrase: process.env.PICKYA_CARD_APPLE_KEY_PASSPHRASE };
}

export function googleCardConfig() {
  const origin = cardOrigin();
  const issuer = process.env.PICKYA_CARD_GOOGLE_ISSUER_ID;
  const classId = process.env.PICKYA_CARD_GOOGLE_CLASS_ID;
  const email = process.env.PICKYA_CARD_GOOGLE_CLIENT_EMAIL;
  const key = pem(process.env.PICKYA_CARD_GOOGLE_PRIVATE_KEY);
  if (!origin || !issuer || !/^\d+$/.test(issuer) || !classId?.startsWith(`${issuer}.`) ||
      !/^[\w.\d-]+$/.test(classId) || !email || !key) return null;
  return { origin, issuer, classId, email, key };
}

export function cardAvailability() {
  const issuing = process.env.PICKYA_WALLET_MODE === "live" && process.env.PICKYA_CARD_ENABLE_PUBLIC === "true";
  return {
    apple: issuing && Boolean(appleCardConfig()),
    google: issuing && Boolean(googleCardConfig()),
  };
}
