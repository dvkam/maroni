import {
  BeaconErrorType,
  type BeaconMessageEnvelopeV3,
  BeaconMessageType,
  StorageKey,
  WalletClient as WalletClientClass,
  getSenderId,
} from "@ecadlabs/beacon-wallet";
import { type Persistor } from "redux-persist";

import { clearAllPersistedQueryCaches } from "../queries/persistence";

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
  });
};

export const WalletClient =
  typeof window === "undefined" || typeof window.localStorage === "undefined" // cucumber or react-native, stub it
    ? ({} as unknown as WalletClientClass)
    : createWalletClient();

export const rejectUnsupportedBeaconV3Request = async (request: BeaconMessageEnvelopeV3) => {
  const message = {
    type: BeaconMessageType.Error,
    errorType: BeaconErrorType.UNKNOWN_ERROR,
  };

  await WalletClient.respond({
    id: request.id,
    version: "3",
    senderId: await getSenderId(await WalletClient.beaconId),
    message,
  });
};

export const logout = (persistor: Persistor, keepLocalStorageKeys: readonly string[] = []) =>
  WalletClient.destroy()
    .catch(() => {})
    .finally(async () => {
      persistor.pause();
      const migrationCompleted = localStorage.getItem("migration_to_2_3_5_completed");

      if (keepLocalStorageKeys.length === 0) {
        localStorage.clear(); // TODO: fix for react-native
      } else {
        for (const key of Object.keys(localStorage)) {
          if (!keepLocalStorageKeys.includes(key)) {
            localStorage.removeItem(key);
          }
        }
      }
      sessionStorage.clear();
      if (migrationCompleted) {
        localStorage.setItem("migration_to_2_3_5_completed", "true");
      }

      await clearAllPersistedQueryCaches();

      window.location.replace("/"); // TODO: fix for react-native
    });
