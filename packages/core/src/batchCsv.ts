import {
  type Address,
  type RawPkh,
  isAddressValid,
  isValidContractPkh,
  parseContractPkh,
  parsePkh,
  tezToMutez,
} from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { type Operation } from "./Operation";
import { type Token, getRealAmount, tokenDecimals } from "./Token";

export type BatchCsvRowError = { readonly rowNumber: number; readonly error: string };

type ParseContext = {
  sender: Address;
  getToken: (contract: RawPkh, tokenId: string) => Token | undefined;
};

// Plain decimal notation only. "1e3", "0x10" and "Infinity" are numbers to a parser, but in a
// file that moves money they are far more likely a mistake than an amount.
const DECIMAL = /^\d+(?:\.\d+)?$/;
const WHOLE_NUMBER = /^\d+$/;
// A token's metadata is whatever its contract publishes. Scaling by a fractional or negative
// exponent is not defined, and one with hundreds of digits builds an amount nobody meant.
const USABLE_DECIMALS = /^\d{1,2}$/;

// An amount finer than the asset's smallest unit cannot be sent.
const isWhole = (amount: string) => BigNumber(amount).isInteger();

// Taquito's address check ignores everything from "%" on, but "KT1…%name" names an entrypoint
// and is a different destination from "KT1…": tokens sent there may never be spendable.
const hasEntrypoint = (pkh: string) => pkh.includes("%");

const parseRow = (row: readonly string[], context: ParseContext): Operation | string => {
  const cells = row.map(cell => cell.trim());
  // Only empty cells at the end are dropped. An empty cell in the middle keeps its place, so
  // that what follows it is not read as a different column.
  while (cells.at(-1) === "") {
    cells.pop();
  }
  if (cells.length < 2 || cells.length > 4) {
    return "Invalid csv format";
  }
  const [recipientPkh = "", prettyAmount = "", contractPkh, tokenId = "0"] = cells;

  if (hasEntrypoint(recipientPkh) || !isAddressValid(recipientPkh)) {
    return "Invalid csv value: recipient";
  }
  const recipient = parsePkh(recipientPkh);

  if (!DECIMAL.test(prettyAmount)) {
    return "Invalid csv value: amount";
  }

  if (contractPkh === undefined) {
    const amount = tezToMutez(prettyAmount).toFixed();
    return isWhole(amount) ? { type: "tez", recipient, amount } : "Invalid csv value: amount";
  }

  if (hasEntrypoint(contractPkh) || !isValidContractPkh(contractPkh)) {
    return "Invalid csv value: contract address";
  }
  if (!WHOLE_NUMBER.test(tokenId)) {
    return "Invalid csv value: tokenId";
  }
  const token = context.getToken(contractPkh, tokenId);
  if (token === undefined) {
    return `Unknown token ${contractPkh} ${tokenId}`;
  }
  if (!USABLE_DECIMALS.test(tokenDecimals(token))) {
    return `Unusable decimals for token ${contractPkh} ${tokenId}`;
  }
  const amount = getRealAmount(token, prettyAmount);
  if (!isWhole(amount)) {
    return "Invalid csv value: amount";
  }

  const transfer = { sender: context.sender, recipient, contract: parseContractPkh(contractPkh) };
  return token.type === "fa1.2"
    ? { type: "fa1.2", ...transfer, tokenId: "0", amount }
    : { type: "fa2", ...transfer, tokenId, amount };
};

/**
 * Turns the rows of a batch file into transfers.
 *
 * A row is `recipient, amount` for tez, or `recipient, amount, contract[, token id]` for a
 * token, with amounts in whole units ("1.5", not mutez). Splitting the file into rows and
 * cells is the caller's job.
 *
 * Every row is checked. `errors` lists the rows that could not be used, numbered from 1. It
 * does not throw: whatever goes wrong with a row is reported as that row's error.
 */
export const parseBatchCsvRows = (
  rows: readonly (readonly string[])[],
  context: ParseContext
): { readonly operations: readonly Operation[]; readonly errors: readonly BatchCsvRowError[] } => {
  const operations: Operation[] = [];
  const errors: BatchCsvRowError[] = [];
  for (const [index, row] of rows.entries()) {
    let parsed: Operation | string;
    try {
      parsed = parseRow(row, context);
    } catch (error) {
      // A bad row must not hide the rest of the file, nor which row it was.
      parsed = error instanceof Error ? error.message : String(error);
    }
    if (typeof parsed === "string") {
      errors.push({ rowNumber: index + 1, error: parsed });
    } else {
      operations.push(parsed);
    }
  }
  return { operations, errors };
};
