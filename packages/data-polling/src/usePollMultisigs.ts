import { useQuery } from "@tanstack/react-query";
import { getRelevantMultisigContracts } from "@maroni/multisig";
import { queryKeys, useImplicitAccounts, useSelectedNetwork } from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { useEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

// Each check downloads every multisig contract of the network, and being added as a signer to a
// new multisig is rare, so a user without multisigs only looks for new ones about once a minute.
export const NO_MULTISIGS_REFRESH = 10 * BLOCK_TIME;

export const usePollMultisigs = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();
  const addresses = useImplicitAccounts().map(account => account.address.pkh);
  const addressesKey = addresses.join(",");
  const prevAddressesKeyRef = useRef(addressesKey);

  const query = useQuery({
    queryKey: queryKeys.multisigs(network),
    queryFn: async () => getRelevantMultisigContracts(new Set(addresses), network),
    retry: false, // retries are handled by the underlying functions
    refetchInterval: q => (q.state.data?.length === 0 ? NO_MULTISIGS_REFRESH : BLOCK_TIME),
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
