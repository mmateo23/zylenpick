import { notFound } from "next/navigation";
import { WalletStudio } from "@/components/wallet/wallet-studio";
import { walletDemoEnabled, walletDemos } from "@/features/wallet/demo";
import { getNoIndexMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = getNoIndexMetadata({ title: "Wallet Studio", description: "Demostración local de Pickya Wallet." });

export default function WalletStudioPage() {
  if (!walletDemoEnabled()) notFound();
  return <main><WalletStudio passes={[walletDemos[0], walletDemos[1]]} demo/></main>;
}
