import { type Network, type RawPkh } from "@maroni/tezos";
import {
  type getOperationStreamPage,
  type getRelatedTokenTransfers,
  type getTokenTransfers,
} from "@maroni/tzkt";

export type ExportFormat = "csv_standard" | "csv_koinly" | "csv_cointracker" | "json" | "pdf_print";

/** One row of the exported ledger. All amounts are decimal strings in the asset's own unit. */
export type ExportRecord = {
  readonly timestamp: string;
  readonly level: number;
  /** Operation hash. Empty for a token transfer that belongs to none of the fetched operations. */
  readonly hash: string;
  /** TzKT id of the operation or, for a token transfer row, of the transfer. */
  readonly sourceId: number;
  /** 0 for the operation itself, 1 and up for the token transfers it caused, in TzKT order. */
  readonly sourceOrder: number;
  readonly kind: string;
  readonly direction: "in" | "out" | "self" | "fee_only";
  readonly assetSymbol: string;
  readonly assetContract: string | null;
  readonly tokenId: string | null;
  readonly amount: string;
  /**
   * Everything the wallet paid for the operation: baker fee, storage fee and allocation fee.
   * "0" unless this is the operation's own row and one of the exported addresses sent it.
   */
  readonly feeXtz: string;
  readonly bakerFeeXtz: string;
  /** Storage fee plus allocation fee. */
  readonly storageFeeXtz: string;
  readonly counterparty: string | null;
  readonly status: string;
  readonly network: string;
};

export type ExportProgress = { readonly fetched: number; readonly page: number };

export type ExportRequest = {
  readonly addresses: readonly RawPkh[];
  readonly network: Network;
  /** Inclusive bounds, ISO-8601 in UTC (`YYYY-MM-DDTHH:mm:ssZ`). */
  readonly fromTimestamp?: string | undefined;
  readonly toTimestamp?: string | undefined;
  readonly format: ExportFormat;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((progress: ExportProgress) => void) | undefined;
};

export type ExportArtifact = {
  readonly filename: string;
  readonly mimeType: string;
  readonly content: string;
  readonly recordCount: number;
};

export type ExportMeta = {
  readonly networkName: string;
  readonly generatedAt: string;
  readonly addresses: readonly string[];
};

/** The TzKT calls the export makes; replaceable in tests. */
export type ExportDeps = {
  readonly fetchOperationPage?: typeof getOperationStreamPage;
  readonly fetchTransferPage?: typeof getTokenTransfers;
  readonly fetchRelatedTransfers?: typeof getRelatedTokenTransfers;
};
