import { QueryClientProvider } from "@tanstack/react-query";
import { attachQueryPersistence, createIndexedDBStorage, makeQueryClient } from "@maroni/state";
import { type PropsWithChildren, useEffect } from "react";

export const queryClient = makeQueryClient();

const persistence = attachQueryPersistence(queryClient, {
  storage: createIndexedDBStorage({ dbName: "maroni-desktop-query-cache" }),
});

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
