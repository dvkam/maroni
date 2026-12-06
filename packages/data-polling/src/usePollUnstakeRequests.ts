import { useQuery } from "@tanstack/react-query";
import {
  queryKeys,
  transformUnstakeRequests,
  useAllAccounts,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getPendingUnstakeRequests } from "@maroni/tzkt";
import { useEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollUnstakeRequests = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();
  const addresses = useAllAccounts().map(account => account.address.pkh);
  const addressesKey = addresses.join(",");
  const prevAddressesKeyRef = useRef(addressesKey);

  const query = useQuery({
    queryKey: queryKeys.unstakeRequests(network),
    queryFn: async () =>
      transformUnstakeRequests(await getPendingUnstakeRequests(network, addresses)),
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
