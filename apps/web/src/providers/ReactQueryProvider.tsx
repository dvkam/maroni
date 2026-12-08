import { QueryClientProvider } from "@tanstack/react-query";
import { attachQueryPersistence, createIndexedDBStorage, makeQueryClient } from "@maroni/state";
import { type PropsWithChildren, useEffect } from "react";

export const queryClient = makeQueryClient();

const persistence = attachQueryPersistence(queryClient, {
  storage: createIndexedDBStorage({ dbName: "maroni-web-query-cache" }),
});

// Kick off non-blocking async hydration immediately at module load so cached
// balances and assets are ready before or alongside initial mount without
// blocking synchronous boot reads.
void persistence.hydrate();

export const ReactQueryProvider = ({ children }: PropsWithChildren) => {
  useEffect(() => {
    const handlePageHide = () => {
      void persistence.persistNow();
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, []);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
};
