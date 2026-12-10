import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deriveAccountSignals,
  queryKeys,
  setAccountSignalsData,
  setLatestBlockData,
  transformAccountStates,
  useAllAccounts,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getAccountsWithLevel, getLatestBlock } from "@maroni/tzkt";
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
      const { accounts: accountPages, level } = await getAccountsWithLevel(addresses, network);
      const accounts = accountPages.flat();
      const result = transformAccountStates(accounts);
      if (latestAddressesKeyRef.current !== requestedKey) {
        throw new Error("Stale account states response discarded");
      }
      setAccountSignalsData(queryClient, network, deriveAccountSignals(addresses, accounts));
      if (level !== undefined) {
        // The block level rides along with every TzKT response, so there is no need to poll
        // /v1/blocks separately.
        setLatestBlockData(queryClient, network, { level });
      } else {
        // A TzKT deployment that doesn't expose the level header: ask for the block instead.
        void getLatestBlock(network)
          .then(block => setLatestBlockData(queryClient, network, block))
          .catch(() => {});
      }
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
