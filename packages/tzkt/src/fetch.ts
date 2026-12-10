import {
  type Delegate,
  type OffsetParameter,
  type SortParameter,
  blocksGet,
  delegatesGet,
  operationsGetByHash,
  operationsGetDelegations,
  operationsGetOriginations,
  operationsGetTransactions,
  tokensGetTokenBalances,
  tokensGetTokenTransfers,
} from "@tzkt/sdk-api";
import * as tzktApi from "@tzkt/sdk-api";
import { type Network, type RawPkh, requireTzktApiUrl } from "@maroni/tezos";

import {
  type DelegationOperation,
  type FinalizeUnstakeOperation,
  type OriginationOperation,
  type RawTzktAccount,
  type RawTzktBlock,
  type RawTzktTokenBalance,
  type RawTzktTokenTransfer,
  type RawTzktUnstakeRequest,
  type StakeOperation,
  type StakingOperation,
  type TokenTransferOperation,
  type TransactionOperation,
  type TzktCombinedOperation,
  type UnstakeOperation,
} from "./types";
import { withRateLimit } from "./withRateLimit";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// Every TzKT response carries the level the indexer has synced to and exposes it to browsers
// through CORS, so a poll that already fetches data also tells us the latest block for free.
const readTzktLevel = (response: Response): number | undefined => {
  const level = Number(response.headers.get("Tzkt-Level"));
  return Number.isSafeInteger(level) && level > 0 ? level : undefined;
};

export const fetchTzktArrayWithLevel = async (
  url: string
): Promise<{ rows: unknown[]; level: number | undefined }> => {
  const response = await fetch(url);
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

export const fetchTzktArray = async (url: string): Promise<unknown[]> =>
  (await fetchTzktArrayWithLevel(url)).rows;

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
  options: {
    offset?: OffsetParameter;
    sort: SortParameter;
    limit: number;
  }
): Promise<DelegationOperation[]> =>
  withRateLimit(async () => {
    const rows: unknown[] = await operationsGetDelegations(
      { sender: { in: [addresses.join(",")] }, ...options },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    );
    return rows.filter((row): row is DelegationOperation => hasNumericId(row));
  });

export const getTransactions = async (
  addresses: RawPkh[],
  network: Network,
  options: {
    offset?: OffsetParameter;
    sort: SortParameter;
    limit: number;
  }
): Promise<TransactionOperation[]> =>
  withRateLimit(async () => {
    const rows: unknown[] = await operationsGetTransactions(
      {
        anyof: { fields: ["sender", "target", "initiator"], in: [addresses.join(",")] },
        ...options,
      },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    );
    return rows.filter((row): row is TransactionOperation => hasNumericId(row));
  });

export const getOriginations = async (
  addresses: RawPkh[],
  network: Network,
  options: {
    offset?: OffsetParameter;
    sort: SortParameter;
    limit: number;
  }
): Promise<OriginationOperation[]> =>
  withRateLimit(async () => {
    const rows: unknown[] = await operationsGetOriginations(
      { sender: { in: [addresses.join(",")] }, ...options },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    );
    return rows.filter((row): row is OriginationOperation => hasNumericId(row));
  });

export const getStakingOperations = async (
  addresses: RawPkh[],
  network: Network,
  options: {
    offset?: OffsetParameter;
    sort: SortParameter;
    limit: number;
  }
): Promise<StakingOperation[]> =>
  withRateLimit(async () => {
    const params = new URLSearchParams(
      Object.entries({
        limit: options.limit,
        "sender.in": addresses.join(","),
        "sort.asc": options.sort.asc,
        "sort.desc": options.sort.desc,
        "offset.cr": options.offset?.cr,
        // TODO: add select.fields
      })
        .filter((entry): entry is [string, string | number] => Boolean(entry[1]))
        .map(([key, value]) => [key, String(value)])
    );
    const data = await fetchTzktArray(
      `${requireTzktApiUrl(network)}/v1/operations/staking?${params}`
    );
    return data.filter(isRawStakingItem).map(toStakingOperation);
  });

// It returns all transactions, delegations, contract originations & token transfers for given addresses
// You will get them interleaved and  sorted by ID and up to the specified limit (100 by default)
// ID is a shared sequence among all operations in TzKT so it's safe to use it for sorting & pagination
export const getCombinedOperations = async (
  addresses: RawPkh[],
  network: Network,
  options?: {
    lastId?: number;
    limit?: number;
    sort?: "asc" | "desc";
  }
): Promise<TzktCombinedOperation[]> => {
  const limit = options?.limit !== undefined && options.limit !== 0 ? options.limit : 100;
  const sort = options?.sort ?? "desc";
  const tzktRequestOptions = {
    limit,
    ...(options?.lastId !== undefined && options.lastId !== 0
      ? { offset: { cr: options.lastId } }
      : {}),
    sort: { [sort]: "id" },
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

// This function is used to make sure that if a transaction that we made
// caused a token transfer then we definitely represent it as a token transfer
export const getRelatedTokenTransfers = async (
  transactionIds: number[],
  network: Network
): Promise<RawTzktTokenTransfer[]> => {
  if (transactionIds.length === 0) {
    return [];
  }
  return withRateLimit(async () => {
    const query: Parameters<typeof tokensGetTokenTransfers>[0] = { transactionId: {} };
    // tzkt doesn't work with the `in` operator correctly
    // the only way is to have just one element in it and join it with a comma manually
    Object.assign(query.transactionId!, { in: [transactionIds.join(",")] });
    const rows: unknown[] = await tokensGetTokenTransfers(query, {
      baseUrl: requireTzktApiUrl(network),
    });
    return rows.filter((row): row is RawTzktTokenTransfer => hasNumericId(row));
  });
};

// Some of token transfers are not associated with user's transactions directly.
// For example, account A calls a function to transfer tokens from account B to account C.
// account B holder won't see it in the transactions list, but token transfers will have this record
export const getTokenTransfers = async (
  addresses: RawPkh[],
  network: Network,
  options: {
    offset?: OffsetParameter;
    sort: SortParameter;
    limit: number;
  }
): Promise<TokenTransferOperation[]> =>
  withRateLimit(async () => {
    const tokenTransfers: unknown[] = await tokensGetTokenTransfers(
      {
        anyof: {
          fields: ["from", "to"],
          in: [addresses.join(",")],
        },
        ...options,
      },
      {
        baseUrl: requireTzktApiUrl(network),
      }
    );
    // other operations have the type field, but token transfers don't
    return tokenTransfers
      .filter((row): row is RawTzktTokenTransfer => hasNumericId(row))
      .map(transfer => ({
        ...transfer,
        type: "token_transfer",
      }));
  });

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
