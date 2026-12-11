import { headGet } from "@tzkt/sdk-api";
import { type Network, requireTzktApiUrl } from "@maroni/tezos";
import {
  type RawTzktTokenTransfer,
  type TokenTransferOperation,
  type TzktStreamOperation,
  getOperationStreamPage,
  getRelatedTokenTransfers,
  getTokenTransfers,
  withRateLimit,
} from "@maroni/tzkt";

import { type ExportDeps, type ExportRequest } from "./types";

const PAGE_SIZE = 1000;

const getHeadTimestamp = async (network: Network, signal?: AbortSignal): Promise<string> =>
  withRateLimit(async () => {
    const baseUrl = requireTzktApiUrl(network);
    const head: unknown = await headGet(signal === undefined ? { baseUrl } : { baseUrl, signal });
    const timestamp =
      typeof head === "object" && head !== null && "timestamp" in head ? head.timestamp : undefined;
    if (typeof timestamp !== "string" || Number.isNaN(Date.parse(timestamp))) {
      throw new Error("TzKT did not report the time of its latest block.");
    }
    return timestamp;
  }, signal);

// The earlier of the requested end and the indexer's latest block. Every block up to that
// moment is indexed already, so operations and token transfers read afterwards describe the
// same history, however long the paging takes.
const snapshotEnd = (requested: string | undefined, head: string): string =>
  requested !== undefined && requested !== "" && Date.parse(requested) <= Date.parse(head)
    ? requested
    : head;

export type AccountHistory = {
  /** Operations of the exported addresses inside the timeframe, newest first. */
  readonly operations: readonly TzktStreamOperation[];
  /** Token transfers caused by one of `operations`, by that operation's TzKT id, in TzKT order. */
  readonly transfersByOperation: ReadonlyMap<number, readonly RawTzktTokenTransfer[]>;
  /** Token transfers of the exported addresses that none of `operations` caused. */
  readonly otherTransfers: readonly RawTzktTokenTransfer[];
};

type HistoryRequest = Pick<
  ExportRequest,
  "addresses" | "network" | "fromTimestamp" | "toTimestamp" | "signal" | "onProgress"
>;

/**
 * Fetches everything an export needs.
 *
 * Operations and token transfers have separate id sequences in TzKT, so each is paged with
 * its own cursor. A transaction can cause several token transfers (a swap has at least two),
 * and all of them are kept. Both streams end at the same moment, fixed before the first page.
 */
export const streamOperations = async (
  request: HistoryRequest,
  deps: ExportDeps = {}
): Promise<AccountHistory> => {
  const { network, fromTimestamp, signal, onProgress } = request;
  const addresses = [...request.addresses];
  const fetchHeadTimestamp = deps.fetchHeadTimestamp ?? getHeadTimestamp;
  const fetchOperationPage = deps.fetchOperationPage ?? getOperationStreamPage;
  const fetchTransferPage = deps.fetchTransferPage ?? getTokenTransfers;
  const fetchRelatedTransfers = deps.fetchRelatedTransfers ?? getRelatedTokenTransfers;

  signal?.throwIfAborted();
  const toTimestamp = snapshotEnd(request.toTimestamp, await fetchHeadTimestamp(network, signal));

  let page = 0;
  let fetched = 0;
  const report = (count: number) => {
    page += 1;
    fetched += count;
    onProgress?.({ fetched, page });
  };

  const operations: TzktStreamOperation[] = [];
  let opLastId: number | undefined;
  for (;;) {
    signal?.throwIfAborted();
    const result = await fetchOperationPage(addresses, network, {
      opLastId,
      limit: PAGE_SIZE,
      fromTimestamp,
      toTimestamp,
      signal,
    });
    operations.push(...result.operations);
    report(result.operations.length);
    if (!result.hasMore || result.nextOpLastId === undefined) {
      break;
    }
    opLastId = result.nextOpLastId;
  }

  const streamedTransfers: TokenTransferOperation[] = [];
  let transferLastId: number | undefined;
  for (;;) {
    signal?.throwIfAborted();
    const batch = await fetchTransferPage(addresses, network, {
      limit: PAGE_SIZE,
      sort: { desc: "id" },
      offset: transferLastId === undefined ? undefined : { cr: transferLastId },
      fromTimestamp,
      toTimestamp,
      signal,
    });
    streamedTransfers.push(...batch);
    report(batch.length);
    const last = batch.at(-1);
    if (batch.length < PAGE_SIZE || last === undefined) {
      break;
    }
    transferLastId = last.id;
  }

  signal?.throwIfAborted();
  const transactionIds = operations
    .filter(operation => operation.type === "transaction")
    .map(operation => operation.id);
  const relatedTransfers = await fetchRelatedTransfers(transactionIds, network, signal);
  report(relatedTransfers.length);

  // A transfer can arrive twice: as a transfer of one of the addresses and as a transfer
  // caused by one of their transactions. Each is kept once, under the transaction if it has one.
  const fetchedTransactions = new Set(transactionIds);
  const seen = new Set<number>();
  const grouped = new Map<number, RawTzktTokenTransfer[]>();
  const otherTransfers: RawTzktTokenTransfer[] = [];
  for (const transfer of [...relatedTransfers, ...streamedTransfers]) {
    if (seen.has(transfer.id)) {
      continue;
    }
    seen.add(transfer.id);
    const { transactionId } = transfer;
    if (transactionId !== undefined && fetchedTransactions.has(transactionId)) {
      grouped.set(transactionId, [...(grouped.get(transactionId) ?? []), transfer]);
    } else {
      otherTransfers.push(transfer);
    }
  }
  for (const transfers of grouped.values()) {
    transfers.sort((a, b) => a.id - b.id);
  }

  return { operations, transfersByOperation: grouped, otherTransfers };
};
