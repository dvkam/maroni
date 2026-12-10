import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AccountSignals,
  mergeTokensData,
  queryKeys,
  transformTokenBalances,
  useAllAccounts,
  useQueryCacheData,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getTokenBalances } from "@maroni/tzkt";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

// While the accounts poll tells us when token balances change we only re-check now and then, as a
// safety net in case a change doesn't show up in the signal.
export const TOKEN_BALANCES_SAFETY_REFRESH = 10 * BLOCK_TIME;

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
  const signals = useQueryCacheData<AccountSignals>(queryKeys.accountSignals(network));
  const tokensSignal = signals?.addressesKey === addressesKey ? signals.tokens : undefined;
  const prevTokensSignalRef = useRef(tokensSignal);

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
    refetchInterval: tokensSignal === undefined ? BLOCK_TIME : TOKEN_BALANCES_SAFETY_REFRESH,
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
    const previous = prevTokensSignalRef.current;
    prevTokensSignalRef.current = tokensSignal;
    if (previous !== undefined && tokensSignal !== undefined && previous !== tokensSignal) {
      void query.refetch();
    }
  }, [tokensSignal, query]);

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
