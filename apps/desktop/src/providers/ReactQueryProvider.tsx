import { QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient } from "@maroni/state";
import { type PropsWithChildren } from "react";

export const queryClient = makeQueryClient();

// The cache is stored, encrypted with the wallet's key, only while the wallet is open: the vault
// attaches that persistence itself (../vault/vault.ts).
export const ReactQueryProvider = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
