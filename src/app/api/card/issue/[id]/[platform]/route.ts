import { appleCardConfig, cardAvailability, googleCardConfig } from "@/features/card/config";
import { appleCardResponse, makeAppleCard } from "@/features/card/apple-wallet";
import { googleSaveUrl, syncGoogleCard } from "@/features/card/google-wallet";
import { CARD_ID, cardHref } from "@/features/card/model";
import { readCard } from "@/features/card/service";
import { businessCatalogue } from "@/features/venues/services/commerce-display";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string; platform: string }> }
) {
  const params = await props.params;
  const { id, platform } = params;
  const availability = cardAvailability();
  if (!CARD_ID.test(id) || !(platform === "apple" ? availability.apple : platform === "google" && availability.google)) {
    return new Response(null, { status: 404, headers });
  }
  try {
    const card = await readCard(id);
    if (!card?.active || !card.venueId || !(await businessCatalogue(card.venueId, 1))) {
      return new Response(null, { status: 404, headers });
    }
    if (platform === "apple") {
      const config = appleCardConfig();
      if (config) return appleCardResponse(await makeAppleCard(card, config));
    }
    if (platform === "google") {
      const config = googleCardConfig();
      if (config && (await syncGoogleCard(card.id, config)) && (await readCard(card.id))?.active) {
        return new Response(null, { status: 303, headers: { ...headers, Location: googleSaveUrl(card.id, config) } });
      }
    }
  } catch {
    // Visitors return to the card rather than seeing issuer errors.
  }
  return new Response(null, { status: 303, headers: {
    ...headers, Location: new URL(`${cardHref(id)}?wallet=unavailable`, request.url).href,
  } });
}
