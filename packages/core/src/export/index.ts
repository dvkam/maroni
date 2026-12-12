import { isEtherlinkMichelson } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { serializeExportRecords } from "./formatters";
import { normalizeHistory } from "./normalize";
import { streamOperations } from "./streamOperations";
import {
  type ExportArtifact,
  type ExportDeps,
  type ExportRecord,
  type ExportRequest,
} from "./types";

export { serializeExportRecords } from "./formatters";
export {
  type ActivityReport,
  type ActivityReportAccount,
  type ActivityReportDetail,
  type ActivityReportInput,
  type ActivityReportRow,
  type ActivityReportTotal,
  PRINTABLE_REPORT_MAX_ROWS,
  buildActivityReport,
} from "./report";
export type {
  ExportArtifact,
  ExportCaveat,
  ExportDeps,
  ExportFileFormat,
  ExportFormat,
  ExportMeta,
  ExportProgress,
  ExportRecord,
  ExportRequest,
} from "./types";

/** Above this many rows the caller should warn before serializing: the file is built in memory. */
export const EXPORT_ROW_WARNING_THRESHOLD = 50_000;

const assertExportable = (request: Pick<ExportRequest, "network">) => {
  // There is no TzKT indexer behind Etherlink's Michelson interface to read history from.
  if (isEtherlinkMichelson(request.network)) {
    throw new CustomError("Activity export is not available on this network.");
  }
};

/** Fetches the history of the given accounts inside the timeframe as ledger rows, oldest first. */
export const fetchExportRecords = async (
  request: Omit<ExportRequest, "format">,
  deps?: ExportDeps
): Promise<ExportRecord[]> => {
  assertExportable(request);
  const history = await streamOperations(request, deps);
  return normalizeHistory(history, request.addresses, request.network.name);
};

/** Fetches the history and renders it in the requested format. */
export const exportAccountHistory = async (
  request: ExportRequest,
  deps?: ExportDeps
): Promise<ExportArtifact> => {
  const records = await fetchExportRecords(request, deps);
  return serializeExportRecords(records, request.format, {
    networkName: request.network.name,
    generatedAt: new Date().toISOString(),
    addresses: request.addresses,
  });
};
