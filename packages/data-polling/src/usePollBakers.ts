import { useQuery } from "@tanstack/react-query";
import { queryKeys, useSelectedNetwork } from "@maroni/state";
import { getBakers } from "@maroni/tzkt";
import { hoursToMilliseconds } from "date-fns";
import { useEffect } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

const BAKERS_REFRESH_RATE = hoursToMilliseconds(2);

export const usePollBakers = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();

  const query = useQuery({
    queryKey: queryKeys.bakers(network),
    queryFn: async () => getBakers(network),
    retry: false, // retries are handled by the underlying functions
    refetchInterval: BAKERS_REFRESH_RATE,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    gcTime: Infinity,
  });

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
