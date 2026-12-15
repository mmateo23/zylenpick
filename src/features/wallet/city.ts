import "server-only";

import { cityDisplayName } from "@/features/cities/identity";
import { CARD_ID } from "@/features/card/model";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { walletImagePath } from "./assets";
import type { WalletPass } from "./model";

export async function readCityWalletPass(id: string): Promise<WalletPass | null> {
  if (!CARD_ID.test(id)) return null;
  const db = createSupabaseAdminClient((url, init) => fetch(url, { ...init, cache: "no-store" }));
  const { data, error } = await db.rpc("read_city_wallet_pass", { p_pass_id: id });
  if (error) throw new Error("No se pudo consultar el pase de ciudad.");
  if (!data) return null;
  const pass = data as WalletPass;
  const slug = pass.destination.split("/").at(-1);
  const city = pass.name.replace(/^Pickyalo /, "");
  return { ...pass, name: "Pickyalo " + cityDisplayName(slug, city), image: walletImagePath(pass.image) };
}
