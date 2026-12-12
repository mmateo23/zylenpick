import type { Database } from "@/types/database";
import { getPricePresentation } from "./price-display";

type ItemPrice = Pick<Database["public"]["Tables"]["menu_items"]["Row"],
  "price_amount" | "currency" | "price_display_mode" | "price_display_text">;

export function publicLabel(item: ItemPrice, visible: boolean) {
  const mode = item.price_display_mode;
  if (visible !== true || !["fixed", "from", "variable"].includes(mode) ||
      !Number.isFinite(item.price_amount) || !/^[A-Z]{3}$/.test(item.currency)) return null;
  if (mode === "variable" && !item.price_display_text?.trim()) return null;
  return getPricePresentation({
    priceAmount: item.price_amount, currency: item.currency, priceDisplayMode: mode,
    priceDisplayText: item.price_display_text, pricesVisible: visible,
  }).label;
}
