import { useQueryClient } from "@tanstack/react-query";
import { setPollingStatusData, useRecordSelectedNetworkChainId } from "@maroni/state";
import { fromUnixTime } from "date-fns";
import { useEffect } from "react";

import { usePollAccountStates } from "./usePollAccountStates";
import { usePollBakers } from "./usePollBakers";
import { usePollConversionRate } from "./usePollConversionRate";
import { usePollMultisigs } from "./usePollMultisigs";
import { usePollPendingOperations } from "./usePollPendingOperations";
import { usePollProtocolSettings } from "./usePollProtocolSettings";
import { usePollTokenBalances } from "./usePollTokenBalances";
import { usePollUnstakeRequests } from "./usePollUnstakeRequests";

export const useDataPolling = () => {
  const queryClient = useQueryClient();
  useRecordSelectedNetworkChainId();

  const pollers = [
    usePollAccountStates(),
    usePollBakers(),
    usePollConversionRate(),
    usePollMultisigs(),
    usePollPendingOperations(),
    usePollProtocolSettings(),
    usePollTokenBalances(),
    usePollUnstakeRequests(),
  ];

  const isFetching = pollers.some(poller => poller.isFetching);
  const lastUpdatedAt = Math.max(...pollers.map(poller => poller.dataUpdatedAt));

  useEffect(() => {
    setPollingStatusData(queryClient, prev => ({
      isLoading: isFetching,
      lastTimeUpdated:
        !isFetching && lastUpdatedAt
          ? fromUnixTime(Math.round(lastUpdatedAt / 1000)).toUTCString()
          : (prev?.lastTimeUpdated ?? null),
    }));
  }, [queryClient, isFetching, lastUpdatedAt]);

  return {
    isFetching,
  };
};
