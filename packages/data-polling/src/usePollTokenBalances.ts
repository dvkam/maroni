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
import { useEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollTokenBalances = () => {
  const queryClient = useQueryClient();
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();
  const addresses = useAllAccounts().map(account => account.address.pkh);
  const addressesKey = addresses.join(",");
  const prevAddressesKeyRef = useRef(addressesKey);

  const query = useQuery({
    queryKey: queryKeys.tokenBalances(network),
    queryFn: async () => {
      const rawBalances = (await getTokenBalances(addresses, network)).flat();
      const tokens = rawBalances.map(({ token, lastLevel }) => ({ ...token, lastLevel }));
      mergeTokensData(queryClient, network, tokens);
      return transformTokenBalances(rawBalances);
    },
    retry: false, // retries are handled by the underlying functions
    refetchInterval: BLOCK_TIME,
    refetchIntervalInBackground: true,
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
