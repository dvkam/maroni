import { QueryClientProvider } from "@tanstack/react-query";
import {
  NONCE_NAME,
  attachQueryPersistence,
  createIndexedDBStorage,
  makeQueryClient,
  webQueryCacheCodec,
} from "@maroni/state";
import { type PropsWithChildren, useEffect } from "react";

export const queryClient = makeQueryClient();

// The cache is encrypted with the nonce of the unlocked tab. Writing it is asynchronous, so the
// write on pagehide may not finish before the page is gone; the throttled writes while data
// changes are what keep it current.
const persistence = attachQueryPersistence(queryClient, {
  storage: createIndexedDBStorage({ dbName: "maroni-web-query-cache" }),
  codec: webQueryCacheCodec,
});

const hasSessionNonce = () => Boolean(sessionStorage.getItem(NONCE_NAME));

// Only hydrate cached wallet data when this tab holds an unlocked session.
// When a tab reopens after closing (no session nonce), wipe the cache left
// behind instead of keeping it: this tab has no key to read it with.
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
