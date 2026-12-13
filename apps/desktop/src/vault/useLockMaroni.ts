import { useSyncExternalStore } from "react";

import { vault } from "./appVault";

/**
 * Lock Maroni, as the side menu and the Security settings offer it: locks the open wallet with
 * no reason for the lock screen to give. `isLocking` while the lock is under way, from wherever
 * it came; a second request then does nothing.
 */
export const useLockMaroni = () => {
  const isLocking = useSyncExternalStore(vault.subscribe, vault.isLocking);
  return {
    isLocking,
    lock: () => {
      void vault.lock("manual");
    },
  };
};
