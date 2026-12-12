import { ScreenPlayer } from "@/components/screen/screen-player";
import { getNoIndexMetadata } from "@/lib/seo";

export const metadata = getNoIndexMetadata({
  title: "Pickya Screen",
  description: "Reproductor de Pickya Screen.",
});

export default function ScreenPage() {
  return <ScreenPlayer />;
}
