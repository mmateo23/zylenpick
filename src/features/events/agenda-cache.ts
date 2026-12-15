import { revalidatePath, revalidateTag } from "next/cache";

export function refreshPublicAgenda() {
  revalidateTag("public-agenda", { expire: 0 });
  revalidatePath("/eventos");
  revalidatePath("/eventos/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/sitemap.xml");
}
