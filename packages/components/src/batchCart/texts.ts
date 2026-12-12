import { operationsText } from "@maroni/state";

/**
 * What the web cart and the desktop batch page say about adding to the batch, importing a file,
 * editing a row and templates. Both screens take their words from here, so the two apps say the
 * same thing.
 */

export { ADD_TO_BATCH } from "./addToBatch";

/** The most transfers one file may hold. See `csvImport.ts` for why. */
export const MAX_BATCH_CSV_ROWS = 200;
/** The largest file read. Two hundred rows of addresses and amounts take well under half of it. */
export const MAX_BATCH_CSV_KB = 64;

export const IMPORT_CSV_LABEL = "Import CSV file";

/** The accepted format, as both apps state it next to the import. */
export const CSV_FORMAT_HELP =
  "One transfer per row: recipient, amount for tez, or recipient, amount, token contract, token ID for a token (leave out the ID for 0). Write amounts as in the send form, like 1.5. A first row of column names is skipped.";

export const CSV_NOT_CSV = "This is not a CSV file. Choose a file whose name ends in .csv.";
export const CSV_EMPTY = "This file is empty. Add a row for each transfer.";
export const CSV_HEADER_ONLY =
  "This file has only a row of column names. Add a row for each transfer.";
export const CSV_TOO_LARGE = `This file is over ${MAX_BATCH_CSV_KB} KB, more than a batch can hold. A file can have at most ${MAX_BATCH_CSV_ROWS} transfers.`;
export const csvTooManyRows = (count: number) =>
  `This file has ${count} transfers. Import at most ${MAX_BATCH_CSV_ROWS} at a time, so that the batch fits in one operation.`;
export const csvRowsFailed = (count: number) =>
  `Nothing was added. Fix ${count === 1 ? "this row" : `these ${count} rows`} and import the file again.`;
export const csvRowError = (rowNumber: number, error: string) => `Row ${rowNumber}: ${error}`;
export const csvMoreRows = (count: number) =>
  `And ${count} more ${count === 1 ? "row" : "rows"} with an error.`;
export const csvImported = (count: number, fileName: string, account: string) =>
  `Added ${operationsText(count)} from ${fileName} to ${account}.`;

export const editOperationLabel = (position: number) => `Edit operation ${position}`;
export const EDIT_TO_LABEL = "To";
export const EDIT_SAVE = "Save";
export const EDIT_CANCEL = "Cancel";

export const TEMPLATES_TITLE = "Templates";
export const noTemplates = (network: string) =>
  `No templates on ${network} yet. Save a batch as a template to queue it again later.`;
export const templatesIntro = (network: string, account: string | undefined) =>
  account === undefined
    ? `Saved on ${network}. Loading one adds its operations to the batch of the account you choose.`
    : `Saved on ${network}. Loading one adds its operations to the batch of ${account}.`;
export const SAVE_AS_TEMPLATE = "Save as template";
export const SAVE_TEMPLATE = "Save template";
export const TEMPLATE_NAME_LABEL = "Name";
export const LOAD_TEMPLATE = "Load";
export const loadTemplateLabel = (name: string) => `Load template ${name}`;
export const renameTemplateLabel = (name: string) => `Rename template ${name}`;
export const deleteTemplateLabel = (name: string) => `Delete template ${name}`;
export const DELETE_TEMPLATE = "Delete template";
export const deleteTemplateQuestion = (name: string) =>
  `Delete the template “${name}”? Batches it was loaded into keep their operations. This cannot be undone.`;
export const templateSaved = (name: string, count: number) =>
  `Saved “${name}” with ${operationsText(count)}.`;
export const templateLoaded = (name: string, count: number, account: string) =>
  `Added ${operationsText(count)} from “${name}” to ${account}.`;
export const TEMPLATE_CANNOT_HOLD =
  "This batch has a contract call or a contract origination, which a template cannot load. Remove them to save the rest as a template.";
