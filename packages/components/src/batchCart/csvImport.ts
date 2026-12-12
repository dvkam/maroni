import { type BatchCsvRowError, type Operation, type Token, parseBatchCsvRows } from "@maroni/core";
import { type Address, type RawPkh, isAddressValid } from "@maroni/tezos";

import {
  CSV_EMPTY,
  CSV_HEADER_ONLY,
  CSV_NOT_CSV,
  CSV_TOO_LARGE,
  MAX_BATCH_CSV_KB,
  MAX_BATCH_CSV_ROWS,
  csvRowsFailed,
  csvTooManyRows,
} from "./texts";

/*
 * A batch is signed as one operation, and the node takes an operation of at most 32 KB. A token
 * transfer takes about 150 bytes of it and a tez transfer about 60, so 200 token transfers fill
 * an operation. A file is held to that, so that whatever it holds can be signed in one go.
 */

/** What the screens show of a failed import: a headline and, for rows, which ones and why. */
export type CsvImportProblem = {
  readonly problem: string;
  /** The rows that failed, by their number in the file. The first few only. */
  readonly rows: readonly BatchCsvRowError[];
  /** How many more rows failed than `rows` lists. */
  readonly moreRows: number;
};

export type CsvImportOutcome =
  | { readonly ok: true; readonly operations: readonly Operation[] }
  | ({ readonly ok: false } & CsvImportProblem);

/** How many failed rows the screens list. The rest are counted. */
export const LISTED_ROW_ERRORS = 10;

const failure = (
  problem: string,
  rows: readonly BatchCsvRowError[] = []
): { readonly ok: false } & CsvImportProblem => ({
  ok: false,
  problem,
  rows: rows.slice(0, LISTED_ROW_ERRORS),
  moreRows: Math.max(0, rows.length - LISTED_ROW_ERRORS),
});

/**
 * Whether a chosen file is one to read: a CSV file, not empty and not larger than a batch can
 * hold. Spreadsheet apps on Windows label CSV files in several ways, so the name decides.
 */
export const csvFileProblem = (file: {
  readonly name: string;
  readonly type: string;
  readonly size: number;
}): CsvImportProblem | undefined => {
  if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
    return failure(CSV_NOT_CSV);
  }
  if (file.size === 0) {
    return failure(CSV_EMPTY);
  }
  if (file.size > MAX_BATCH_CSV_KB * 1024) {
    return failure(CSV_TOO_LARGE);
  }
  return undefined;
};

const PLAIN_NUMBER = /^\d+(?:\.\d+)?$/;

// A first row whose recipient is no address and whose amount is no number names the columns.
// A mistyped transfer still has one of the two, so it is reported rather than skipped.
const namesColumns = (cells: readonly string[]) => {
  const [recipient = "", amount = ""] = cells.map(cell => cell.trim());
  return !isAddressValid(recipient) && !PLAIN_NUMBER.test(amount);
};

/** A problem the CSV reader found, on the row it names (counted from 0, as the reader does). */
export type CsvReadError = { readonly row?: number | undefined; readonly message: string };

/**
 * Turns the rows of a CSV file into the operations of a batch, or says why it cannot.
 *
 * `rows` are the file's rows as the reader split them, empty ones included, so that the row
 * numbers in the errors are the file's. Nothing is added unless every row can be: a batch half
 * imported leaves a person to work out which transfers are in it, and importing the fixed file
 * again would add the good rows twice.
 */
export const importBatchCsvRows = (
  rows: readonly (readonly string[])[],
  readErrors: readonly CsvReadError[],
  context: {
    sender: Address;
    getToken: (contract: RawPkh, tokenId: string) => Token | undefined;
  }
): CsvImportOutcome => {
  const filled = rows
    .map((cells, index) => ({ rowNumber: index + 1, cells }))
    .filter(({ cells }) => cells.some(cell => cell.trim() !== ""));
  const [first] = filled;
  if (first === undefined) {
    return failure(CSV_EMPTY);
  }
  const transfers = namesColumns(first.cells) ? filled.slice(1) : filled;
  if (transfers.length === 0) {
    return failure(CSV_HEADER_ONLY);
  }
  if (transfers.length > MAX_BATCH_CSV_ROWS) {
    return failure(csvTooManyRows(transfers.length));
  }

  const { operations, errors } = parseBatchCsvRows(
    transfers.map(({ cells }) => cells),
    context
  );
  const byRow = new Map<number, string>();
  for (const { row, message } of readErrors) {
    if (row !== undefined) {
      byRow.set(row + 1, message);
    }
  }
  for (const { rowNumber, error } of errors) {
    const fileRow = transfers[rowNumber - 1]?.rowNumber ?? rowNumber;
    byRow.set(fileRow, byRow.get(fileRow) ?? error);
  }
  if (byRow.size === 0) {
    return { ok: true, operations };
  }
  const failed = [...byRow]
    .map(([rowNumber, error]) => ({ rowNumber, error }))
    .toSorted((a, b) => a.rowNumber - b.rowNumber);
  return failure(csvRowsFailed(failed.length), failed);
};
