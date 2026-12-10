import { QueryClient, hashKey, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { type Delegate } from "@maroni/core";
import {
  type Multisig,
  type MultisigOperation,
  type MultisigPendingOperations,
} from "@maroni/multisig";
import { type Network, type RawPkh } from "@maroni/tezos";
import {
  type RawTzktAccount,
  type RawTzktTokenBalance,
  type RawTzktTokenInfo,
  type RawTzktTokenTransfer,
  type RawTzktUnstakeRequest,
} from "@maroni/tzkt";

import { isPollingQueryKey, queryKeys } from "./queryKeys";
import {
  type AccountSignals,
  type AccountStatesMap,
  type AccountTokenBalancesMap,
  type AccountUnstakeRequestsMap,
  type BlockInfo,
  type PollingStatus,
  type ProtocolSettings,
  type TokenTransfersMap,
  type TokensMap,
  mergeTokenTransfersMap,
  mergeTokensMap,
  transformAccountStates,
  transformPendingOperations,
  transformTokenBalances,
  transformUnstakeRequests,
} from "./transforms";

export const makeQueryClient = () => new QueryClient();

export const useQueryCacheData = <T>(queryKey: readonly unknown[], fallback?: T): T | undefined => {
  const queryClient = useQueryClient();
  const queryHash = hashKey(queryKey);

  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      queryClient.getQueryCache().subscribe(event => {
        if (event.query.queryHash === queryHash) {
          onStoreChange();
        }
      }),
    [queryClient, queryHash]
  );

  const data = useSyncExternalStore(
    subscribe,
    () => queryClient.getQueryData<T>(queryKey),
    () => queryClient.getQueryData<T>(queryKey)
  );

  return data ?? fallback;
};

export const setAccountStatesData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  rawAccounts: RawTzktAccount[]
) => {
  queryClient.setQueryData<AccountStatesMap>(queryKeys.accountStates(network), prev => ({
    ...prev,
    ...transformAccountStates(rawAccounts),
  }));
};

export const setTokenBalancesData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  rawTokenBalances: RawTzktTokenBalance[]
) => {
  queryClient.setQueryData<AccountTokenBalancesMap>(
    queryKeys.tokenBalances(network),
    transformTokenBalances(rawTokenBalances)
  );
};

export const setUnstakeRequestsData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  rawRequests: RawTzktUnstakeRequest[]
) => {
  queryClient.setQueryData<AccountUnstakeRequestsMap>(
    queryKeys.unstakeRequests(network),
    transformUnstakeRequests(rawRequests)
  );
};

export const setAccountSignalsData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  signals: AccountSignals
) => {
  const queryKey = queryKeys.accountSignals(network);
  // Nothing observes this entry (readers only subscribe to the cache), so without this it would be
  // garbage-collected after the default 5 minutes and briefly look like "no signal" until the next
  // accounts response rebuilt it. Not persisted: it is not in PERSISTABLE_QUERY_KEYS.
  queryClient.setQueryDefaults(queryKey, { gcTime: Infinity });
  queryClient.setQueryData<AccountSignals>(queryKey, signals);
};

export const setLatestBlockData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  block: BlockInfo
) => {
  const queryKey = queryKeys.latestBlock(network);
  // The dedicated block poll used to observe (and so keep) this entry. Now only the accounts poll
  // writes it and readers merely subscribe to the cache, so without this it would be
  // garbage-collected after the default 5 minutes and the level would briefly disappear.
  queryClient.setQueryDefaults(queryKey, { gcTime: Infinity });
  queryClient.setQueryData<BlockInfo>(queryKey, block);
};

export const setBakersData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  bakers: Delegate[]
) => {
  queryClient.setQueryData<Delegate[]>(queryKeys.bakers(network), bakers);
};

export const setConversionRateData = (queryClient: QueryClient, rate: number | undefined) => {
  queryClient.setQueryData<number | undefined>(queryKeys.conversionRate(), rate);
};

export const setProtocolSettingsData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  settings: ProtocolSettings
) => {
  queryClient.setQueryData<ProtocolSettings>(queryKeys.protocolSettings(network), settings);
};

export const setMultisigsData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  multisigs: Multisig[]
) => {
  queryClient.setQueryData<Multisig[]>(queryKeys.multisigs(network), multisigs);
};

export const setPendingOperationsData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  operations: MultisigOperation[]
) => {
  queryClient.setQueryData<MultisigPendingOperations>(
    queryKeys.pendingOperations(network),
    transformPendingOperations(operations)
  );
};

const setPersistentQueryData = <T>(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  updater: T | ((prev: T | undefined) => T)
) => {
  queryClient.setQueryDefaults(queryKey, { gcTime: Infinity });
  queryClient.setQueryData<T>(queryKey, updater);
};

export const mergeTokensData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  rawTokens: RawTzktTokenInfo[]
) => {
  setPersistentQueryData<TokensMap>(queryClient, queryKeys.tokens(network), prev =>
    mergeTokensMap(prev, rawTokens)
  );
};

export const mergeTokenTransfersData = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  transfers: RawTzktTokenTransfer[]
) => {
  setPersistentQueryData<TokenTransfersMap>(queryClient, queryKeys.tokenTransfers(network), prev =>
    mergeTokenTransfersMap(prev, transfers)
  );
};

export const setPollingStatusData = (
  queryClient: QueryClient,
  updater: PollingStatus | ((prev: PollingStatus | undefined) => PollingStatus)
) => {
  setPersistentQueryData<PollingStatus>(queryClient, queryKeys.pollingStatus(), updater);
};

export const removeAccountsFromCache = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  pkhs: RawPkh[]
) => {
  const pkhSet = new Set(pkhs);

  queryClient.setQueryData<AccountStatesMap>(queryKeys.accountStates(network), prev => {
    if (!prev) {
      return prev;
    }
    return Object.fromEntries(Object.entries(prev).filter(([pkh]) => !pkhSet.has(pkh)));
  });

  queryClient.setQueryData<AccountTokenBalancesMap>(queryKeys.tokenBalances(network), prev => {
    if (!prev) {
      return prev;
    }
    return Object.fromEntries(Object.entries(prev).filter(([pkh]) => !pkhSet.has(pkh)));
  });

  queryClient.setQueryData<AccountUnstakeRequestsMap>(queryKeys.unstakeRequests(network), prev => {
    if (!prev) {
      return prev;
    }
    return Object.fromEntries(Object.entries(prev).filter(([pkh]) => !pkhSet.has(pkh)));
  });
};

export const removePendingOperationsFromCache = (
  queryClient: QueryClient,
  network: Pick<Network, "name">,
  bigmapIds: string[]
) => {
  const bigmapIdSet = new Set(bigmapIds);

  queryClient.setQueryData<MultisigPendingOperations>(
    queryKeys.pendingOperations(network),
    prev => {
      if (!prev) {
        return prev;
      }
      return Object.fromEntries(Object.entries(prev).filter(([id]) => !bigmapIdSet.has(id)));
    }
  );
};

export const refetchAllPolling = (queryClient: QueryClient) => {
  setPersistentQueryData<number>(queryClient, queryKeys.refetchTrigger(), prev => (prev ?? 0) + 1);
  void queryClient.refetchQueries({
    predicate: query =>
      isPollingQueryKey(query.queryKey) &&
      (typeof query.options.queryFn === "function" ||
        query.observers.some(obs => typeof obs.options.queryFn === "function")),
  });
};
