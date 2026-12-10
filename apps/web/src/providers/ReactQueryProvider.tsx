import { QueryClientProvider } from "@tanstack/react-query";
import {
  NONCE_NAME,
  attachQueryPersistence,
  createIndexedDBStorage,
  makeQueryClient,
} from "@maroni/state";
import { type PropsWithChildren, useEffect } from "react";

export const queryClient = makeQueryClient();

const persistence = attachQueryPersistence(queryClient, {
  storage: createIndexedDBStorage({ dbName: "maroni-web-query-cache" }),
});

const hasSessionNonce = () => Boolean(sessionStorage.getItem(NONCE_NAME));

// Only hydrate cached wallet data when this tab holds an unlocked session.
// When a tab reopens after closing (no session nonce), wipe any leftover
// unencrypted cache instead of hydrating it onto the locked screen.
if (hasSessionNonce()) {
  void persistence.hydrate();
} else {
  void persistence.clear();
}

export const ReactQueryProvider = ({ children }: PropsWithChildren) => {
  useEffect(() => {
    const handlePageHide = () => {
      if (hasSessionNonce()) {
        void persistence.persistNow();
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, []);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
};
