import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@maroni/state";
import { getTezosPriceInUSD } from "@maroni/tzkt";
import { minutesToMilliseconds } from "date-fns";
import { useEffect } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

const CONVERSION_RATE_REFRESH_RATE = minutesToMilliseconds(5);

export const usePollConversionRate = () => {
  const handleError = useReactQueryErrorHandler();

  const query = useQuery({
    queryKey: queryKeys.conversionRate(),
    queryFn: getTezosPriceInUSD,
    refetchInterval: CONVERSION_RATE_REFRESH_RATE,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    gcTime: Infinity,
  });

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
