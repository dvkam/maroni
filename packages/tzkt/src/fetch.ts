import {
  type Delegate,
  type OffsetParameter,
  type SortParameter,
  blocksGet,
  delegatesGet,
  operationsGetByHash,
  operationsGetDelegations,
  operationsGetOriginations,
  operationsGetReveals,
  operationsGetTransactions,
  tokensGetTokenBalances,
  tokensGetTokenTransfers,
} from "@tzkt/sdk-api";
import * as tzktApi from "@tzkt/sdk-api";
import { type Network, type RawPkh, isEtherlinkMichelson, requireTzktApiUrl } from "@maroni/tezos";

import {
  type DelegationOperation,
  type FinalizeUnstakeOperation,
  type OriginationOperation,
  type RawTzktAccount,
  type RawTzktBlock,
  type RawTzktTokenBalance,
  type RawTzktTokenTransfer,
  type RawTzktUnstakeRequest,
  type RevealOperation,
  type StakeOperation,
  type StakingOperation,
  type TokenTransferOperation,
  type TransactionOperation,
  type TzktCombinedOperation,
  type TzktOperationStreamPage,
  type TzktStreamOperation,
  type UnstakeOperation,
} from "./types";
import { withRateLimit } from "./withRateLimit";

export type TzktTimeframeOptions = {
  fromTimestamp?: string | undefined;
  toTimestamp?: string | undefined;
};

export type TzktOperationQueryOptions = TzktTimeframeOptions & {
  offset?: OffsetParameter | undefined;
  sort: SortParameter;
  limit: number;
  signal?: AbortSignal | undefined;
};

export type GetRevealsOptions = TzktTimeframeOptions & {
  offset?: OffsetParameter | undefined;
  lastId?: number | undefined;
  sort?: SortParameter | undefined;
  limit?: number | undefined;
  signal?: AbortSignal | undefined;
};

export type GetOperationStreamPageOptions = TzktTimeframeOptions & {
  opLastId?: number | undefined;
  limit?: number | undefined;
  signal?: AbortSignal | undefined;
};

const DEFAULT_EXPORT_PAGE_LIMIT = 1000;
const RELATED_TRANSFERS_CHUNK_SIZE = 100;
const RELATED_TRANSFERS_LIMIT = 10000;

const assertTzktNetwork = (network: Network): string => {
  if (isEtherlinkMichelson(network)) {
    throw new Error("TzKT is unavailable on Etherlink Michelson.");
  }
  return requireTzktApiUrl(network);
};

const buildTimestampFilter = (
  options?: TzktTimeframeOptions
): { ge?: string; le?: string } | undefined => {
  const filter: { ge?: string; le?: string } = {};
  if (options?.fromTimestamp !== undefined && options.fromTimestamp !== "") {
    filter.ge = options.fromTimestamp;
  }
  if (options?.toTimestamp !== undefined && options.toTimestamp !== "") {
    filter.le = options.toTimestamp;
  }
  return Object.keys(filter).length > 0 ? filter : undefined;
};

const buildSdkQueryOptions = (options: TzktOperationQueryOptions) => {
  const timestamp = buildTimestampFilter(options);
  return {
    limit: options.limit,
    sort: options.sort,
    ...(options.offset !== undefined ? { offset: options.offset } : {}),
    ...(timestamp !== undefined ? { timestamp } : {}),
  };
};

const buildRequestOpts = (
  baseUrl: string,
  signal?: AbortSignal
): { baseUrl: string; signal?: AbortSignal } => ({
  baseUrl,
  ...(signal !== undefined ? { signal } : {}),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// Every TzKT response carries the level the indexer has synced to and exposes it to browsers
// through CORS, so a poll that already fetches data also tells us the latest block for free.
const readTzktLevel = (response: Response): number | undefined => {
  const level = Number(response.headers.get("Tzkt-Level"));
  return Number.isSafeInteger(level) && level > 0 ? level : undefined;
};

export const fetchTzktArrayWithLevel = async (
  url: string,
  signal?: AbortSignal
): Promise<{ rows: unknown[]; level: number | undefined }> => {
  const response = signal !== undefined ? await fetch(url, { signal }) : await fetch(url);
  if (!response.ok) {
    throw Object.assign(new Error(`TzKT request failed with status ${response.status}`), {
      status: response.status,
      data: await response.text(),
    });
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("Expected a list in the TzKT response");
  }
  const rows: unknown[] = data;
  return { rows, level: readTzktLevel(response) };
};

export const fetchTzktArray = async (url: string, signal?: AbortSignal): Promise<unknown[]> =>
  (await fetchTzktArrayWithLevel(url, signal)).rows;

const hasNumericId = (value: unknown): value is { id: number } =>
  isRecord(value) && typeof value["id"] === "number";

const isRawTzktAccount = (value: unknown): value is RawTzktAccount =>
  isRecord(value) && typeof value["address"] === "string";

const isRawTzktTokenBalance = (value: unknown): value is RawTzktTokenBalance => isRecord(value);

type RawStakingItem =
  | (Omit<StakeOperation, "type"> & { action: "stake" })
  | (Omit<UnstakeOperation, "type"> & { action: "unstake" })
  | (Omit<FinalizeUnstakeOperation, "type"> & { action: "finalize" });

const isRawStakingItem = (value: unknown): value is RawStakingItem =>
  isRecord(value) &&
  (value["action"] === "stake" || value["action"] === "unstake" || value["action"] === "finalize");

const toStakingOperation = (item: RawStakingItem): StakingOperation => {
  switch (item.action) {
    case "stake":
      return { ...item, type: "stake" };
    case "unstake":
      return { ...item, type: "unstake" };
    case "finalize":
      return { ...item, type: "finalize" };
    default: {
      const exhaustive: never = item;
      throw new Error(`Unknown staking action: ${String(exhaustive)}`);
    }
  }
};

type RawUnstakeRequestItem = {
  cycle: RawTzktUnstakeRequest["cycle"];
  actualAmount: RawTzktUnstakeRequest["amount"];
  staker: RawTzktUnstakeRequest["staker"];
  status: RawTzktUnstakeRequest["status"];
};

const isRawUnstakeRequestItem = (value: unknown): value is RawUnstakeRequestItem =>
  isRecord(value) &&
  typeof value["cycle"] === "number" &&
  typeof value["actualAmount"] === "number" &&
  isRecord(value["staker"]) &&
  (value["status"] === "pending" ||
    value["status"] === "finalizable" ||
    value["status"] === "finalized");

export const getAccountsWithLevel = async (
  pkhs: string[],
  network: Network
): Promise<{ accounts: RawTzktAccount[]; level: number | undefined }> =>
  withRateLimit(async () => {
    const { rows, level } = await fetchTzktArrayWithLevel(
      `${requireTzktApiUrl(network)}/v1/accounts?${new URLSearchParams({
        ["address.in"]: pkhs.join(","),
        ["select.fields"]:
          "address,balance,delegate,stakedBalance,unstakedBalance,rollupBonds,smartRollupBonds,tokenBalancesCount,tokenTransfersCount",
      })}`
    );
    return { accounts: rows.filter(isRawTzktAccount), level };
  });

export const getAccounts = async (pkhs: string[], network: Network): Promise<RawTzktAccount[]> =>
  (await getAccountsWithLevel(pkhs, network)).accounts;

export const getTokenBalances = async (
  pkhs: string[],
  network: Network
): Promise<RawTzktTokenBalance[]> =>
  withRateLimit(async () => {
    const rows: unknown[] = await tokensGetTokenBalances(
      {
        account: { in: [pkhs.join(",")] },
        balance: { gt: "0" },
        limit: 10000,
      },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    );
    return rows.filter(isRawTzktTokenBalance);
  });

export const getDelegations = async (
  addresses: RawPkh[],
  network: Network,
  options: TzktOperationQueryOptions
): Promise<DelegationOperation[]> => {
  const baseUrl = assertTzktNetwork(network);
  return withRateLimit(async () => {
    const rows: unknown[] = await operationsGetDelegations(
      {
        sender: { in: [addresses.join(",")] },
        ...buildSdkQueryOptions(options),
      },
      buildRequestOpts(baseUrl, options.signal)
    );
    return rows.filter((row): row is DelegationOperation => hasNumericId(row));
  }, options.signal);
};

export const getTransactions = async (
  addresses: RawPkh[],
  network: Network,
  options: TzktOperationQueryOptions
): Promise<TransactionOperation[]> => {
  const baseUrl = assertTzktNetwork(network);
  return withRateLimit(async () => {
    const rows: unknown[] = await operationsGetTransactions(
      {
        anyof: { fields: ["sender", "target", "initiator"], in: [addresses.join(",")] },
        ...buildSdkQueryOptions(options),
      },
      buildRequestOpts(baseUrl, options.signal)
    );
    return rows.filter((row): row is TransactionOperation => hasNumericId(row));
  }, options.signal);
};

export const getOriginations = async (
  addresses: RawPkh[],
  network: Network,
  options: TzktOperationQueryOptions
): Promise<OriginationOperation[]> => {
  const baseUrl = assertTzktNetwork(network);
  return withRateLimit(async () => {
    const rows: unknown[] = await operationsGetOriginations(
      {
        sender: { in: [addresses.join(",")] },
        ...buildSdkQueryOptions(options),
      },
      buildRequestOpts(baseUrl, options.signal)
    );
    return rows.filter((row): row is OriginationOperation => hasNumericId(row));
  }, options.signal);
};

export const getReveals = async (
  addresses: RawPkh[],
  network: Network,
  options?: GetRevealsOptions
): Promise<RevealOperation[]> => {
  const baseUrl = assertTzktNetwork(network);
  const limit = options?.limit !== undefined && options.limit > 0 ? options.limit : 100;
  const sort = options?.sort ?? { desc: "id" };
  const offset =
    options?.offset ??
    (options?.lastId !== undefined && options.lastId !== 0 ? { cr: options.lastId } : undefined);
  const timestamp = buildTimestampFilter(options);
  return withRateLimit(async () => {
    const rows: unknown[] = await operationsGetReveals(
      {
        sender: { in: [addresses.join(",")] },
        limit,
        sort,
        ...(offset !== undefined ? { offset } : {}),
        ...(timestamp !== undefined ? { timestamp } : {}),
      },
      buildRequestOpts(baseUrl, options?.signal)
    );
    return rows
      .filter((row): row is RevealOperation => hasNumericId(row))
      .map((row): RevealOperation => ({ ...row, type: "reveal" }));
  }, options?.signal);
};

export const getStakingOperations = async (
  addresses: RawPkh[],
  network: Network,
  options: TzktOperationQueryOptions
): Promise<StakingOperation[]> => {
  const baseUrl = assertTzktNetwork(network);
  return withRateLimit(async () => {
    const params = new URLSearchParams(
      Object.entries({
        limit: options.limit,
        "sender.in": addresses.join(","),
        "sort.asc": options.sort.asc,
        "sort.desc": options.sort.desc,
        "offset.cr": options.offset?.cr,
        "timestamp.ge": options.fromTimestamp,
        "timestamp.le": options.toTimestamp,
        // TODO: add select.fields
      })
        .filter((entry): entry is [string, string | number] => Boolean(entry[1]))
        .map(([key, value]) => [key, String(value)])
    );
    const data = await fetchTzktArray(`${baseUrl}/v1/operations/staking?${params}`, options.signal);
    return data.filter(isRawStakingItem).map(toStakingOperation);
  }, options.signal);
};

// It returns all transactions, delegations, contract originations & token transfers for given addresses
// You will get them interleaved and  sorted by ID and up to the specified limit (100 by default)
// ID is a shared sequence among all operations in TzKT so it's safe to use it for sorting & pagination
export const getCombinedOperations = async (
  addresses: RawPkh[],
  network: Network,
  options?: TzktTimeframeOptions & {
    lastId?: number | undefined;
    limit?: number | undefined;
    sort?: "asc" | "desc" | undefined;
    signal?: AbortSignal | undefined;
  }
): Promise<TzktCombinedOperation[]> => {
  assertTzktNetwork(network);
  const limit = options?.limit !== undefined && options.limit !== 0 ? options.limit : 100;
  const sort = options?.sort ?? "desc";
  const tzktRequestOptions: TzktOperationQueryOptions = {
    limit,
    ...(options?.lastId !== undefined && options.lastId !== 0
      ? { offset: { cr: options.lastId } }
      : {}),
    sort: { [sort]: "id" },
    ...(options?.fromTimestamp !== undefined ? { fromTimestamp: options.fromTimestamp } : {}),
    ...(options?.toTimestamp !== undefined ? { toTimestamp: options.toTimestamp } : {}),
    ...(options?.signal !== undefined ? { signal: options.signal } : {}),
  };

  // TODO: use `select` to cut the amount of data we receive where possible
  const operations = await Promise.all([
    getTransactions(addresses, network, tzktRequestOptions),
    getDelegations(addresses, network, tzktRequestOptions),
    getOriginations(addresses, network, tzktRequestOptions),
    getTokenTransfers(addresses, network, tzktRequestOptions),
    getStakingOperations(addresses, network, tzktRequestOptions),
  ]);

  const combined = operations.flat();
  combined.sort((a, b) => (sort === "asc" ? a.id - b.id : b.id - a.id));
  return combined.slice(0, limit);
};

// Paginates the 5 shared-sequence /v1/operations/* endpoints (transactions, delegations,
// originations, staking, reveals) independently of /v1/tokens/transfers so Operation.Id
// and TokenTransfer.Id cursors are never mixed.
export const getOperationStreamPage = async (
  addresses: RawPkh[],
  network: Network,
  options?: GetOperationStreamPageOptions
): Promise<TzktOperationStreamPage> => {
  assertTzktNetwork(network);
  if (addresses.length === 0) {
    return { operations: [], nextOpLastId: undefined, hasMore: false };
  }
  const limit =
    options?.limit !== undefined && options.limit > 0 ? options.limit : DEFAULT_EXPORT_PAGE_LIMIT;
  const requestOptions: TzktOperationQueryOptions = {
    limit,
    ...(options?.opLastId !== undefined && options.opLastId !== 0
      ? { offset: { cr: options.opLastId } }
      : {}),
    sort: { desc: "id" },
    ...(options?.fromTimestamp !== undefined ? { fromTimestamp: options.fromTimestamp } : {}),
    ...(options?.toTimestamp !== undefined ? { toTimestamp: options.toTimestamp } : {}),
    ...(options?.signal !== undefined ? { signal: options.signal } : {}),
  };

  const batches = await Promise.all([
    getTransactions(addresses, network, requestOptions),
    getDelegations(addresses, network, requestOptions),
    getOriginations(addresses, network, requestOptions),
    getStakingOperations(addresses, network, requestOptions),
    getReveals(addresses, network, requestOptions),
  ]);

  const merged: TzktStreamOperation[] = batches.flat();
  merged.sort((a, b) => b.id - a.id);
  const operations = merged.slice(0, limit);
  const nextOpLastId = operations.at(-1)?.id;
  const hasMore =
    operations.length > 0 &&
    (batches.some(batch => batch.length >= limit) || operations.length >= limit);

  return {
    operations,
    nextOpLastId,
    hasMore,
  };
};

// This function is used to make sure that if a transaction that we made
// caused a token transfer then we definitely represent it as a token transfer
export const getRelatedTokenTransfers = async (
  transactionIds: number[],
  network: Network,
  signal?: AbortSignal
): Promise<RawTzktTokenTransfer[]> => {
  const baseUrl = assertTzktNetwork(network);
  if (transactionIds.length === 0) {
    return [];
  }
  const uniqueIds = Array.from(new Set(transactionIds));
  const chunks: number[][] = [];
  for (let i = 0; i < uniqueIds.length; i += RELATED_TRANSFERS_CHUNK_SIZE) {
    chunks.push(uniqueIds.slice(i, i + RELATED_TRANSFERS_CHUNK_SIZE));
  }
  const requestOpts = buildRequestOpts(baseUrl, signal);

  const results = await Promise.all(
    chunks.map(async chunk =>
      withRateLimit(async () => {
        const transactionIdFilter: NonNullable<
          NonNullable<Parameters<typeof tokensGetTokenTransfers>[0]>["transactionId"]
        > = {};
        // tzkt doesn't work with the `in` operator correctly
        // the only way is to have just one element in it and join it with a comma manually
        Object.assign(transactionIdFilter, { in: [chunk.join(",")] });
        const rows: unknown[] = await tokensGetTokenTransfers(
          {
            transactionId: transactionIdFilter,
            limit: RELATED_TRANSFERS_LIMIT,
          },
          requestOpts
        );
        return rows.filter((row): row is RawTzktTokenTransfer => hasNumericId(row));
      }, signal)
    )
  );

  return results.flat();
};

// Some of token transfers are not associated with user's transactions directly.
// For example, account A calls a function to transfer tokens from account B to account C.
// account B holder won't see it in the transactions list, but token transfers will have this record
export const getTokenTransfers = async (
  addresses: RawPkh[],
  network: Network,
  options: TzktOperationQueryOptions
): Promise<TokenTransferOperation[]> => {
  const baseUrl = assertTzktNetwork(network);
  return withRateLimit(async () => {
    const tokenTransfers: unknown[] = await tokensGetTokenTransfers(
      {
        anyof: {
          fields: ["from", "to"],
          in: [addresses.join(",")],
        },
        ...buildSdkQueryOptions(options),
      },
      buildRequestOpts(baseUrl, options.signal)
    );
    // other operations have the type field, but token transfers don't
    return tokenTransfers
      .filter((row): row is RawTzktTokenTransfer => hasNumericId(row))
      .map(transfer => ({
        ...transfer,
        type: "token_transfer",
      }));
  }, options.signal);
};

export const getTezosPriceInUSD = async () =>
  withRateLimit(async () => tzktApi.quotesGetLast().then(quote => quote.usd));

export const getLatestBlock = async (network: Network): Promise<RawTzktBlock> =>
  withRateLimit(async () => {
    const [block] = await blocksGet(
      {
        limit: 1,
        select: { fields: ["level,cycle"] },
        sort: { desc: "id" },
      },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    );
    if (!block) {
      throw new Error("No latest block returned by TzKT");
    }
    return { level: block.level!, cycle: block.cycle! };
  });

export const getBakers = async (
  network: Network
): Promise<{ name: string; address: RawPkh; stakingBalance: number }[]> =>
  withRateLimit(async () =>
    delegatesGet(
      {
        active: { eq: true },
        limit: 10000,
        select: { fields: ["address,alias,stakingBalance"] },
      },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    ).then(delegates => {
      const bakers = delegates.map((delegate: Delegate) => ({
        name:
          delegate.alias !== undefined && delegate.alias !== null && delegate.alias !== ""
            ? delegate.alias
            : "Unknown baker",
        address: delegate.address!,
        stakingBalance: delegate.stakingBalance!,
      }));
      bakers.sort((a, b) => b.stakingBalance - a.stakingBalance);
      return bakers;
    })
  );

export const getPendingUnstakeRequests = async (
  network: Network,
  addresses: RawPkh[]
): Promise<RawTzktUnstakeRequest[]> =>
  withRateLimit(async () => {
    const data = await fetchTzktArray(
      `${requireTzktApiUrl(network)}/v1/staking/unstake_requests?${new URLSearchParams({
        limit: "10000",
        "staker.in": addresses.join(","),
        type: "unstake",
        "status.ne": "finalized",
        "select.fields": "cycle,actualAmount,staker,status",
      })}`
    );
    return data.filter(isRawUnstakeRequestItem).map(request => ({
      cycle: request.cycle,
      amount: request.actualAmount,
      staker: request.staker,
      status: request.status,
    }));
  });

export const getOperationsByHash = async (hash: string, network: Network) =>
  withRateLimit(async () => operationsGetByHash(hash, {}, { baseUrl: requireTzktApiUrl(network) }));
