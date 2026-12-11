import { type ExportFormat } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import { type ResolvedTimeframe, timeframeFilePart } from "./timeframe";

/** The formats the core writes as a file. Its printable layout is left to a later change. */
export type ExportFileFormat = Exclude<ExportFormat, "pdf_print">;

const FORMATS = {
  csv_standard: { label: "CSV with every column", filePart: "-standard" },
  csv_koinly: { label: "CSV for Koinly", filePart: "-koinly" },
  csv_cointracker: { label: "CSV for CoinTracker", filePart: "-cointracker" },
  // The extension already says it is JSON.
  json: { label: "JSON", filePart: "" },
} as const satisfies Record<ExportFileFormat, { label: string; filePart: string }>;

export const EXPORT_FILE_FORMATS: readonly {
  readonly value: ExportFileFormat;
  readonly label: string;
}[] = [
  { value: "csv_standard", label: FORMATS.csv_standard.label },
  { value: "csv_koinly", label: FORMATS.csv_koinly.label },
  { value: "csv_cointracker", label: FORMATS.csv_cointracker.label },
  { value: "json", label: FORMATS.json.label },
];

export const toExportFileFormat = (value: string): ExportFileFormat | undefined =>
  EXPORT_FILE_FORMATS.find(format => format.value === value)?.value;

export const isTaxLayout = (format: ExportFileFormat): boolean =>
  format === "csv_koinly" || format === "csv_cointracker";

const fileSafe = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");

/**
 * Says what the file holds:
 * `maroni-activity-<address or "N-accounts">-<network>-<from>-to-<to><format>.<extension>`,
 * for example `maroni-activity-3-accounts-mainnet-2025-01-01-to-2025-12-31-koinly.csv`.
 */
export const exportFileName = ({
  addresses,
  networkName,
  timeframe,
  format,
  extension,
}: {
  addresses: readonly RawPkh[];
  networkName: string;
  timeframe: ResolvedTimeframe;
  format: ExportFileFormat;
  extension: string;
}): string => {
  const [onlyAddress] = addresses;
  const accounts =
    addresses.length === 1 && onlyAddress !== undefined
      ? onlyAddress
      : `${addresses.length}-accounts`;
  const network = fileSafe(networkName) || "network";
  return `maroni-activity-${accounts}-${network}-${timeframeFilePart(timeframe)}${FORMATS[format].filePart}.${extension}`;
};

// Browsers may still be reading the file when click() returns, so its memory is released later.
const RELEASE_AFTER_MS = 60_000;

/**
 * Hands a finished file to the browser's download. The desktop app does the same: Electron asks
 * where to save it and keeps nothing when the user cancels that dialog.
 */
export const saveFile = ({
  content,
  filename,
  mimeType,
}: {
  content: string;
  filename: string;
  mimeType: string;
}): void => {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
};
