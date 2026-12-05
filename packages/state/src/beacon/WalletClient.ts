import { Regions, StorageKey, WalletClient as WalletClientClass } from "@airgap/beacon-wallet";
import { type Persistor } from "redux-persist";

const matrixNodes = {
  [Regions.EUROPE_WEST]: Array.from(
    { length: 8 },
    (_, index) => `beacon-node-${index + 1}.octez.io`
  ),
  [Regions.NORTH_AMERICA_EAST]: [],
  [Regions.NORTH_AMERICA_WEST]: [],
  [Regions.ASIA_EAST]: [],
  [Regions.AUSTRALIA]: [],
};

const createWalletClient = () => {
  const selectedNode = localStorage.getItem(StorageKey.MATRIX_SELECTED_NODE);
  if (selectedNode?.endsWith(".papers.tech")) {
    localStorage.removeItem(StorageKey.MATRIX_SELECTED_NODE);
    localStorage.removeItem(StorageKey.MATRIX_PEER_ROOM_IDS);
    localStorage.removeItem(StorageKey.MATRIX_PRESERVED_STATE);
  }

  return new WalletClientClass({
    name: "Umami",
    iconUrl: "",
    appUrl: "https://umamiwallet.com/",
    matrixNodes,
  });
};

export const WalletClient =
  typeof window === "undefined" || typeof window.localStorage === "undefined" // cucumber or react-native, stub it
    ? ({} as any as WalletClientClass)
    : createWalletClient();

export const logout = (persistor: Persistor) =>
  WalletClient.destroy()
    .catch(() => {})
    .finally(() => {
      persistor.pause();
      const migrationCompleted = localStorage.getItem("migration_to_2_3_5_completed");

      localStorage.clear(); // TODO: fix for react-native
      sessionStorage.clear();
      if (migrationCompleted) {
        localStorage.setItem("migration_to_2_3_5_completed", "true");
      }

      window.location.replace("/"); // TODO: fix for react-native
    });
