import { useQuery } from "@tanstack/react-query";
import {
  type AccountSignals,
  queryKeys,
  transformUnstakeRequests,
  useAllAccounts,
  useQueryCacheData,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getPendingUnstakeRequests } from "@maroni/tzkt";
import { useEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

// Without unstaked tez on any account there cannot be a pending unstake request, so the poll only
// re-checks now and then, as a safety net.
export const UNSTAKE_REQUESTS_SAFETY_REFRESH = 10 * BLOCK_TIME;

export const usePollUnstakeRequests = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();
  const addresses = useAllAccounts().map(account => account.address.pkh);
  const addressesKey = addresses.join(",");
  const prevAddressesKeyRef = useRef(addressesKey);
  const signals = useQueryCacheData<AccountSignals>(queryKeys.accountSignals(network));
  const hasUnstaked = signals?.addressesKey === addressesKey ? signals.hasUnstaked : undefined;
  const prevHasUnstakedRef = useRef(hasUnstaked);

  const query = useQuery({
    queryKey: queryKeys.unstakeRequests(network),
    queryFn: async () =>
      transformUnstakeRequests(await getPendingUnstakeRequests(network, addresses)),
    retry: false, // retries are handled by the underlying functions
    refetchInterval: hasUnstaked === false ? UNSTAKE_REQUESTS_SAFETY_REFRESH : BLOCK_TIME,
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
    const previous = prevHasUnstakedRef.current;
    prevHasUnstakedRef.current = hasUnstaked;
    if (previous !== undefined && hasUnstaked !== undefined && previous !== hasUnstaked) {
      void query.refetch();
    }
  }, [hasUnstaked, query]);

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
