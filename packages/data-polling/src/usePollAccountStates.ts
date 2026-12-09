import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deriveAccountSignals,
  queryKeys,
  setAccountSignalsData,
  transformAccountStates,
  useAllAccounts,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getAccounts } from "@maroni/tzkt";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollAccountStates = () => {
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
    queryKey: queryKeys.accountStates(network),
    queryFn: async () => {
      const requestedKey = addressesKey;
      const accounts = (await getAccounts(addresses, network)).flat();
      const result = transformAccountStates(accounts);
      if (latestAddressesKeyRef.current !== requestedKey) {
        throw new Error("Stale account states response discarded");
      }
      setAccountSignalsData(queryClient, network, deriveAccountSignals(addresses, accounts));
      return result;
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
