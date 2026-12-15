import { walletPreview, type WalletPass, type WalletPlatform } from "../model";

export type WalletSimulation = {
  mode: "simulation";
  platform: WalletPlatform;
  operation: "issue" | "update";
  pass: string;
  revision: string;
  preview: ReturnType<typeof walletPreview>;
};

function provider(platform: WalletPlatform) {
  function simulate(pass: WalletPass, operation: WalletSimulation["operation"]): WalletSimulation {
    if (operation === "issue" && !pass.active) throw new Error("La tarjeta está desactivada.");
    return { mode: "simulation", platform, operation, pass: pass.id, revision: pass.revision,
      preview: walletPreview(pass, platform) };
  }

  return {
    issue: (pass: WalletPass) => simulate(pass, "issue"),
    update: (pass: WalletPass) => simulate(pass, "update"),
  };
}

export const simulatedWalletProviders = { apple: provider("apple"), google: provider("google") };
