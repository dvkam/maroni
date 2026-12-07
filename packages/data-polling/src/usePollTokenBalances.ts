import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  mergeTokensData,
  queryKeys,
  transformTokenBalances,
  useAllAccounts,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getTokenBalances } from "@maroni/tzkt";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollTokenBalances = () => {
  const queryClient = useQueryClient();
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();
  const addresses = useAllAccounts().map(account => account.address.pkh);
  const addressesKey = addresses.join(",");
  const prevAddressesKeyRef = useRef(addressesKey);
  const latestAddressesKeyRef = useRef(addressesKey);
  useLayoutEffect(() => {
    latestAddressesKeyRef.current = addressesKey;
  }, [addressesKey]);

  const query = useQuery({
    queryKey: queryKeys.tokenBalances(network),
    queryFn: async () => {
      const requestedKey = addressesKey;
      const rawBalances = (await getTokenBalances(addresses, network)).flat();
      if (latestAddressesKeyRef.current !== requestedKey) {
        throw new Error("Stale token balances response discarded");
      }
      const tokens = rawBalances.map(({ token, lastLevel }) => ({ ...token, lastLevel }));
      mergeTokensData(queryClient, network, tokens);
      return transformTokenBalances(rawBalances);
    },
    networkMode: "online",
    retry: false, // retries are handled by the underlying functions
    refetchInterval: BLOCK_TIME,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    gcTime: Infinity,
  });

  useEffect(() => {
    if (prevAddressesKeyRef.current !== addressesKey) {
      prevAddressesKeyRef.current = addressesKey;
      void query.refetch();
    }
  }, [addressesKey, query]);

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
