import { type Network, type RawPkh } from "@maroni/tezos";
import {
  type getOperationStreamPage,
  type getRelatedTokenTransfers,
  type getTokenTransfers,
} from "@maroni/tzkt";

export type ExportFormat = "csv_standard" | "csv_koinly" | "csv_cointracker" | "json" | "pdf_print";

/**
 * The formats written as a file. `pdf_print` is a report for a person, built by
 * `buildActivityReport` and printed by the app.
 */
export type ExportFileFormat = Exclude<ExportFormat, "pdf_print">;

/** One row of the exported ledger. All amounts are decimal strings. */
export type ExportRecord = {
  readonly timestamp: string;
  readonly level: number;
  /** Operation hash. Empty for a token transfer that belongs to none of the fetched operations. */
  readonly hash: string;
  /**
   * TzKT id of the operation its signer submitted (the top-level operation, not an internal one)
   * that this row is part of. Null when that operation is not in the export, for example for a
   * token transfer or an internal payment inside somebody else's operation.
   */
  readonly operationId: number | null;
  /** TzKT id of the operation or, for a token transfer row, of the transfer. */
  readonly sourceId: number;
  /** 0 for the operation itself, 1 and up for the token transfers it caused, in TzKT order. */
  readonly sourceOrder: number;
  readonly kind: string;
  readonly direction: "in" | "out" | "self" | "fee_only";
  readonly assetSymbol: string;
  readonly assetContract: string | null;
  readonly tokenId: string | null;
  /** In the unit `amountUnit` names. */
  readonly amount: string;
  /**
   * `asset`: whole units of the asset (tez, or tokens scaled by their decimals).
   * `base_units`: the token's smallest unit as recorded on chain, because its decimals are
   * unknown or unusable; such an amount must not be read as whole tokens.
   */
  readonly amountUnit: "asset" | "base_units";
  /**
   * Everything the wallet paid for the operation: baker fee, storage fee and allocation fee,
   * including the storage and allocation fees of the internal operations it caused. "0" unless
   * this is the row of an operation one of the exported addresses signed.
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
  /**
   * Inclusive bounds, ISO-8601 in UTC (`YYYY-MM-DDTHH:mm:ssZ`). The end never lies past the
   * last block the indexer had when the export started.
   */
  readonly fromTimestamp?: string | undefined;
  readonly toTimestamp?: string | undefined;
  readonly format: ExportFileFormat;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((progress: ExportProgress) => void) | undefined;
};

/** Something a reader must know to read one exported file correctly. */
export type ExportCaveat = {
  /**
   * `base_units`: some amounts in the file are in a token's smallest unit.
   * `tax_layout`: the file is laid out for a tax tool, which merges, drops or reduces rows to fees.
   * `utc`: times in the file are in UTC.
   * `time_zone`: times in the printable report are in the time zone it names.
   * `file_limit`: the file is larger than the tax tool it is laid out for imports in one file.
   */
  readonly kind: "base_units" | "tax_layout" | "utc" | "time_zone" | "file_limit";
  /** The same fact as a sentence for the person who uses the file. */
  readonly text: string;
};

export type ExportArtifact = {
  readonly filename: string;
  readonly mimeType: string;
  readonly content: string;
  readonly recordCount: number;
  /**
   * Activity that no export contains, one sentence per kind. Whoever hands the file to a person
   * shows them this list: the CSV formats have no room for it.
   */
  readonly notIncluded: readonly string[];
  /** What applies to this file in particular, in the order to show it. */
  readonly caveats: readonly ExportCaveat[];
};

export type ExportMeta = {
  readonly networkName: string;
  readonly generatedAt: string;
  readonly addresses: readonly string[];
};

/** The TzKT calls the export makes; replaceable in tests. */
export type ExportDeps = {
  /** Resolves to the timestamp of the latest block the indexer has. */
  readonly fetchHeadTimestamp?: (network: Network, signal?: AbortSignal) => Promise<string>;
  readonly fetchOperationPage?: typeof getOperationStreamPage;
  readonly fetchTransferPage?: typeof getTokenTransfers;
  readonly fetchRelatedTransfers?: typeof getRelatedTokenTransfers;
};
