import { useQuery } from "@tanstack/react-query";
import { queryKeys, useSelectedNetwork } from "@maroni/state";
import { BLOCK_TIME } from "@maroni/tezos";
import { getLatestBlock } from "@maroni/tzkt";
import { useEffect } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollBlock = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();

  const query = useQuery({
    queryKey: queryKeys.latestBlock(network),
    queryFn: async () => getLatestBlock(network),
    retry: false, // retries are handled by the underlying functions
    refetchInterval: BLOCK_TIME,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    gcTime: Infinity,
  });

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
