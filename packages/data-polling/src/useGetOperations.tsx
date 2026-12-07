/* istanbul ignore file */
import {
  type InfiniteQueryObserverBaseResult,
  type QueryClient,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type Account } from "@maroni/core";
import {
  isOptimisticOperation,
  mergeTokenTransfersData,
  mergeTokensData,
  queryKeys,
  reconcileOptimisticOperations,
  useSelectedNetwork,
} from "@maroni/state";
import { BLOCK_TIME, type Network } from "@maroni/tezos";
import {
  type TokenTransferOperation,
  type TzktCombinedOperation,
  getCombinedOperations,
  getRelatedTokenTransfers,
} from "@maroni/tzkt";
import { useCallback, useEffect, useRef } from "react";

import { useReactQueryErrorHandler } from "./useReactQueryErrorHandler";
import { useRefetchTrigger } from "./useRefetchTrigger";

const OPERATIONS_GC_TIME_MS = 30 * 60 * 1000;

type QueryParams =
  | {
      lastId?: number;
      limit?: number;
      sort?: "asc" | "desc";
    }
  | undefined;

type UseGetOperationsResult = {
  operations: TzktCombinedOperation[];
  isFirstLoad: boolean;
  isLoading: boolean;
  hasMore: boolean;
  triggerRef: React.RefObject<HTMLDivElement | null>;
  loadMore: InfiniteQueryObserverBaseResult["fetchNextPage"];
};

/**
 * Hook to fetch operations for given addresses.
 *
 * It fetches the latest operations on the first load and allows
 * to load more (older) operations as needed.
 *
 * Every {@link BLOCK_TIME} it fetches the latest operations
 * and prepends it to the already fetched operations list.
 *
 * If the refresh button is clicked then it will trigger this behaviour immediately.
 *
 * @param accounts - list of accounts to fetch operations related to
 * @param isEnabled - whether to fetch operations or not
 * @returns
 *   operations - operations ordered by id in descending order
 *   isFirstLoad - true if the first load is in progress
 *   isLoading - true if the next page is being fetched
 *   hasMore - true if there are more operations to fetch
 *   loadMore - function to load more operations (older ones)
 */
export const useGetOperations = (accounts: Account[], isEnabled = true): UseGetOperationsResult => {
  const network = useSelectedNetwork();
  const queryClient = useQueryClient();
  const refetchTrigger = useRefetchTrigger();
  const handleError = useReactQueryErrorHandler();

  const triggerRef = useRef<HTMLDivElement>(null);
  const prevRefetchTriggerRef = useRef(refetchTrigger);
  const validAccounts = accounts.filter(acc => Object.hasOwn(acc, "address"));
  const addresses = validAccounts.map(acc => acc.address.pkh);

  const initialPageParam: QueryParams = {};
  const {
    isFetching,
    data: operations,
    hasNextPage,
    isLoading,
    fetchNextPage,
    fetchPreviousPage,
    error,
  } = useInfiniteQuery({
    queryFn: async ({ pageParam }: { pageParam: QueryParams }) =>
      fetchOperationsAndUpdateTokensInfo(queryClient, network, validAccounts, pageParam),
    queryKey: queryKeys.operations(network, addresses),
    initialPageParam,
    enabled: isEnabled && addresses.length > 0,
    retry: 3,
    retryDelay: retryCount => retryCount * 2000,
    staleTime: BLOCK_TIME,
    gcTime: OPERATIONS_GC_TIME_MS,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    // next page here means the older operations
    // whilst previous page means the newer operations
    // that's done that way because react-query prepends
    // previous pages to the beginning of the pages list
    getNextPageParam: (lastPage, allPages) => {
      const confirmedOps = lastPage.filter(op => !isOptimisticOperation(op));
      if (confirmedOps.length === 0) {
        return null;
      }

      const minId = allPages
        .flat()
        .reduce<number | undefined>(
          (min, operation) =>
            !isOptimisticOperation(operation) && (min === undefined || operation.id < min)
              ? operation.id
              : min,
          undefined
        );
      if (minId === undefined) {
        return null;
      }

      return { lastId: minId };
    },
    getPreviousPageParam: (_, pages) => {
      const lastId = pages
        .flat()
        .reduce<number | undefined>(
          (maxId, operation) =>
            !isOptimisticOperation(operation) && (maxId === undefined || operation.id > maxId)
              ? operation.id
              : maxId,
          undefined
        );

      // if lastId is not defined it means that there are no operations yet for the accounts
      // but we still need to keep updating the operations list to get ones once they appear
      return lastId !== undefined && lastId !== 0 ? { lastId, sort: "asc" as const } : {};
    },
    select: ({ pages }) =>
      filterDuplicatedTokenTransfers(reconcileOptimisticOperations(pages.flat())),
  });

  useEffect(() => {
    handleError(error);
  }, [handleError, error]);

  const addressesKey = addresses.join(",");
  useEffect(() => {
    if (!isEnabled) {
      return undefined;
    }

    const queryState = queryClient.getQueryState(
      queryKeys.operations(network, addressesKey ? addressesKey.split(",") : [])
    );
    if (queryState?.data !== undefined && Date.now() - queryState.dataUpdatedAt >= BLOCK_TIME) {
      void fetchPreviousPage();
    }

    const interval = setInterval(() => {
      void fetchPreviousPage();
    }, BLOCK_TIME);

    return () => clearInterval(interval);
  }, [fetchPreviousPage, isEnabled, network, addressesKey, queryClient]);

  useEffect(() => {
    if (prevRefetchTriggerRef.current === refetchTrigger) {
      return;
    }
    prevRefetchTriggerRef.current = refetchTrigger;

    if (!isEnabled) {
      return;
    }

    void fetchPreviousPage();
  }, [refetchTrigger, fetchPreviousPage, isEnabled]);

  useEffect(() => {
    if (!isEnabled || !triggerRef.current) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting && hasNextPage && !isLoading) {
          void fetchNextPage();
        }
      },
      {
        root: null,
        rootMargin: "100px",
        threshold: 0,
      }
    );

    observer.observe(triggerRef.current);

    return () => observer.disconnect();
  }, [hasNextPage, isLoading, fetchNextPage, isEnabled]);

  return {
    hasMore: hasNextPage,
    operations: operations ?? [],
    isFirstLoad: isLoading,
    isLoading: isFetching,
    loadMore: fetchNextPage,
    triggerRef,
  };
};

// there are two types of token transfers:
//   - initiated by our accounts. we obtain those through outgoing transactions
//   - initiated by other account. someone sent us a token or token contract owner decided to transfer someone's tokens to another account
//
// to get all of those we need to fetch transactions + their corresponding token transfers (by transaction id)
// and merge it with all token transfers related to our accounts (by destination AND source)
// TODO: Add tests
const fetchOperationsAndUpdateTokensInfo = async (
  queryClient: QueryClient,
  network: Network,
  accounts: Account[],
  options?: QueryParams
) => {
  const operations = await getCombinedOperations(
    accounts.map(acc => acc.address.pkh),
    network,
    options
  );

  const transactionIds = operations
    .filter(operation => operation.type === "transaction")
    .map(operation => operation.id);

  const tokenTransfersInitiatedByOwnedAccounts = await getRelatedTokenTransfers(
    transactionIds,
    network
  );

  const allTokenTransfersRelatedToOwnedAccounts = operations.filter(
    (operation): operation is TokenTransferOperation => operation.type === "token_transfer"
  );

  const allTokenTransfers = [
    ...tokenTransfersInitiatedByOwnedAccounts,
    ...allTokenTransfersRelatedToOwnedAccounts,
  ];

  mergeTokenTransfersData(queryClient, network, allTokenTransfers);
  mergeTokensData(
    queryClient,
    network,
    allTokenTransfers.map(t => t.token)
  );
  return operations;
};

export const prefetchOperations = async (
  queryClient: QueryClient,
  network: Network,
  accounts: Account[]
): Promise<void> => {
  const validAccounts = accounts.filter(acc => Object.hasOwn(acc, "address"));
  if (validAccounts.length === 0) {
    return;
  }

  const addresses = validAccounts.map(acc => acc.address.pkh);
  const initialPageParam: QueryParams = {};
  await queryClient
    .infiniteQuery({
      queryKey: queryKeys.operations(network, addresses),
      queryFn: async ({ pageParam }: { pageParam: QueryParams }) =>
        fetchOperationsAndUpdateTokensInfo(queryClient, network, validAccounts, pageParam),
      initialPageParam,
      getNextPageParam: (lastPage: TzktCombinedOperation[]): QueryParams | null => {
        const confirmedOps = lastPage.filter(op => !isOptimisticOperation(op));
        const lastOp = confirmedOps[confirmedOps.length - 1];
        if (!lastOp) {
          return null;
        }
        return { lastId: lastOp.id };
      },
      staleTime: BLOCK_TIME,
      gcTime: OPERATIONS_GC_TIME_MS,
    })
    .catch(() => undefined);
};

export const usePrefetchOperations = () => {
  const queryClient = useQueryClient();
  const network = useSelectedNetwork();

  return useCallback(
    (accounts: Account[]) => {
      void prefetchOperations(queryClient, network, accounts);
    },
    [queryClient, network]
  );
};

// when we fetch token transfers related to our accounts we might fetch
// the ones which are initiated by us and hence we get duplicates
export const filterDuplicatedTokenTransfers = (
  operations: TzktCombinedOperation[]
): TzktCombinedOperation[] => {
  const transactionIds = new Set(
    operations.filter(op => op.type !== "token_transfer").map(op => op.id)
  );

  return operations.filter(
    op => op.type !== "token_transfer" || !transactionIds.has(op.transactionId!)
  );
};
