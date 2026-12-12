import { type CsvReadError } from "@maroni/components";
import Papa from "papaparse";

/**
 * Splits a CSV file into rows of cells. Empty rows are kept, so that a row's place in the list is
 * its number in the file. The cart loads this, and the CSV reader with it, when a file is chosen.
 */
export const readCsvFile = async (
  file: File
): Promise<{ rows: string[][]; errors: CsvReadError[] }> =>
  new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      complete: ({ data, errors }) =>
        resolve({ rows: data, errors: errors.map(({ row, message }) => ({ row, message })) }),
      error: reject,
    });
  });
