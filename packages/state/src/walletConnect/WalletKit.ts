import { type IWalletKit } from "@reown/walletkit";

export let walletKit: IWalletKit;

export const createWalletKit = async () => {
  const [{ Core }, { WalletKit }] = await Promise.all([
    import("@walletconnect/core"),
    import("@reown/walletkit"),
  ]);
  const core = new Core({
    projectId: "27cab1157f006c2d45f5c10fc2c7c4d4",
  });

  const isWalletKitCore = (value: unknown): value is Parameters<typeof WalletKit.init>[0]["core"] =>
    value instanceof Core;
  if (!isWalletKitCore(core)) {
    throw new Error("Invalid WalletConnect core instance");
  }

  walletKit = await WalletKit.init({
    core,
    metadata: {
      name: "Maroni Wallet",
      description: "Maroni Wallet with WalletConnect",
      url: "https://github.com/dvkam/maroni",
      icons: ["https://raw.githubusercontent.com/dvkam/maroni/main/assets/maroni-logo.png"],
    },
  });

  try {
    const clientId = await walletKit.engine.signClient.core.crypto.getClientId();
    console.log("WalletConnect ClientID: ", clientId);
  } catch (error) {
    console.error("Failed to set WalletConnect clientId in localStorage: ", error);
  }
};
