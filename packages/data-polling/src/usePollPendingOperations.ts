import { useQuery } from "@tanstack/react-query";
import { getPendingOperations } from "@maroni/multisig";
import {
  queryKeys,
  transformPendingOperations,
  useMultisigAccounts,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { useEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollPendingOperations = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();
  const multisigs = useMultisigAccounts();
  const multisigsKey = multisigs.map(m => m.address.pkh).join(",");
  const prevMultisigsKeyRef = useRef(multisigsKey);

  const query = useQuery({
    queryKey: queryKeys.pendingOperations(network),
    queryFn: async () =>
      transformPendingOperations((await getPendingOperations(multisigs, network)).flat()),
    retry: false, // retries are handled by the underlying functions
    refetchInterval: BLOCK_TIME,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    gcTime: Infinity,
  });

  useEffect(() => {
    if (prevMultisigsKeyRef.current !== multisigsKey) {
      prevMultisigsKeyRef.current = multisigsKey;
      void query.refetch();
    }
  }, [multisigsKey, query]);

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
