import "server-only";

import { randomUUID } from "node:crypto";
import { walletFromCard } from "@/features/wallet/card";
import {
  getGoogleWalletAccessToken, googleWalletObject, googleWalletSaveUrl, writeGoogleWalletObject,
} from "@/features/wallet/providers/google";
import { googleCardConfig } from "./config";
import type { PickyaCard } from "./model";
import { cardGoogleLease } from "./service";

type GoogleConfig = NonNullable<ReturnType<typeof googleCardConfig>>;

export function googleCardObject(card: PickyaCard, config: GoogleConfig) {
  return googleWalletObject(walletFromCard(card), config);
}

export const googleSaveUrl = googleWalletSaveUrl;

export async function syncGoogleCard(id: string, config: GoogleConfig) {
  let accessToken: string | undefined;
  // If a second edit arrived during a provider request, push the latest revision.
  for (let attempt = 0; attempt < 2; attempt++) {
    const lease = randomUUID();
    const claim = await cardGoogleLease(id, lease, "claim");
    if (claim?.state === "synced") return true;
    if (claim?.state !== "claimed" || !claim.card) return false;
    try {
      accessToken ??= await getGoogleWalletAccessToken(config);
      await writeGoogleWalletObject(googleCardObject(claim.card, config), accessToken);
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
