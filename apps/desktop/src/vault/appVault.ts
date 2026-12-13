import { createIndexedDBStorage } from "@maroni/state";
import { getLogger } from "@maroni/utils";

import { createVault } from "./vault";
import { queryClient } from "../providers/ReactQueryProvider";
import { store } from "../utils/store";

/**
 * The app's vault, over the app's store and query cache, localStorage and sessionStorage. It
 * reads storage only when first asked (./vault.ts).
 */
export const vault = createVault({
  store,
  queryClient,
  storage: {
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key),
  },
  session: {
    getItem: key => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
    removeItem: key => sessionStorage.removeItem(key),
  },
  queryStorage: () => createIndexedDBStorage({ dbName: "maroni-desktop-query-cache" }),
  reload: () => window.location.reload(),
  report: (message, error) => {
    getLogger().error(message, error === undefined ? undefined : { error });
  },
  onPageHide: listener => {
    window.addEventListener("pagehide", listener);
    return () => window.removeEventListener("pagehide", listener);
  },
});
