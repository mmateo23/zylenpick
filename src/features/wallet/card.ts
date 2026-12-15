import { cardHref, type PickyaCard } from "@/features/card/model";
import { walletImagePath } from "./assets";
import type { WalletPass } from "./model";

export function walletFromCard(card: PickyaCard): WalletPass {
  return {
    id: card.id,
    revision: card.revision,
    product: "card",
    organization: card.organization,
    name: card.displayName,
    headline: card.headline,
    phone: card.phone,
    destination: cardHref(card.id),
    color: card.color,
    active: card.active,
    logo: walletImagePath(card.walletLogo) ?? "/icons/pickyalo-icon-192.png",
    image: walletImagePath(card.walletImage),
  };
}
