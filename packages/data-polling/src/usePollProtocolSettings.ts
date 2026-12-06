import { useQuery } from "@tanstack/react-query";
import { queryKeys, transformProtocolSettings, useSelectedNetwork } from "@maroni/state";
import { getProtocolSettings } from "@maroni/tezos";
import { hoursToMilliseconds } from "date-fns";
import { useEffect } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";

export const usePollProtocolSettings = () => {
  const handleError = useReactQueryErrorHandler();
  const network = useSelectedNetwork();

  const query = useQuery({
    queryKey: queryKeys.protocolSettings(network),
    queryFn: async () => transformProtocolSettings(await getProtocolSettings(network)),
    refetchInterval: hoursToMilliseconds(24),
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    gcTime: Infinity,
  });

  useEffect(() => {
    handleError(query.error);
  }, [handleError, query.error]);

  return query;
};
