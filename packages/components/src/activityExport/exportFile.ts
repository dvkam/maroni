import { type ExportFormat, PRINTABLE_REPORT_MAX_ROWS } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import { type ResolvedTimeframe, timeframeFilePart } from "./timeframe";

const FORMATS = {
  csv_standard: {
    label: "CSV with every column",
    description: "Every field of every row, for a spreadsheet.",
    filePart: "-standard",
  },
  csv_koinly: {
    label: "CSV for Koinly",
    description: "Laid out for import into Koinly.",
    filePart: "-koinly",
  },
  csv_cointracker: {
    label: "CSV for CoinTracker",
    description: "Laid out for import into CoinTracker.",
    filePart: "-cointracker",
  },
  // The extension already says it is JSON.
  json: { label: "JSON", description: "Every field of every row, for a program.", filePart: "" },
  pdf_print: {
    label: "Printable report",
    description:
      "A statement to read, print or save as a PDF, with totals. Up to " +
      `${PRINTABLE_REPORT_MAX_ROWS.toLocaleString("en-US")} rows.`,
    filePart: "-report",
  },
} as const satisfies Record<ExportFormat, { label: string; description: string; filePart: string }>;

/** The formats the export dialog offers, in the order it lists them. */
export const EXPORT_FORMATS: readonly {
  readonly value: ExportFormat;
  readonly label: string;
  /** One line under the choice: what the format is for, and its limit if it has one. */
  readonly description: string;
}[] = (["csv_standard", "csv_koinly", "csv_cointracker", "json", "pdf_print"] as const).map(
  value => ({ value, label: FORMATS[value].label, description: FORMATS[value].description })
);

export const toExportFormat = (value: string): ExportFormat | undefined =>
  EXPORT_FORMATS.find(format => format.value === value)?.value;

export const exportFormatLabel = (format: ExportFormat): string => FORMATS[format].label;

export const exportFormatDescription = (format: ExportFormat): string =>
  FORMATS[format].description;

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
  format: ExportFormat;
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
