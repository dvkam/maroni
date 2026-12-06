import { WalletClient as WalletClientClass } from "@airgap/beacon-wallet";
import { type Persistor } from "redux-persist";

export const WalletClient =
  typeof window === "undefined" || typeof window.localStorage === "undefined" // cucumber or react-native, stub it
    ? ({} as any as WalletClientClass)
    : new WalletClientClass({
        // production
        name: "Umami",
        iconUrl: "",
        appUrl: "https://umamiwallet.com/",
      });

export const logout = (persistor: Persistor, keepLocalStorageKeys: readonly string[] = []) =>
  WalletClient.destroy()
    .catch(() => {})
    .finally(() => {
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

      window.location.replace("/"); // TODO: fix for react-native
    });
