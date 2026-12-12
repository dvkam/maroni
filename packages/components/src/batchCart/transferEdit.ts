import {
  type FA12Transfer,
  type FA2Transfer,
  type Operation,
  type TezTransfer,
  type Token,
  tokenDecimals,
  tokenSymbolSafe,
} from "@maroni/core";
import { type RawPkh, TEZ, TEZ_DECIMALS, isAddressValid, parsePkh } from "@maroni/tezos";

/** The rows of a batch that can be edited in place: transfers of tez or of a token. */
export type EditableTransfer = TezTransfer | FA12Transfer | FA2Transfer;

export const isEditableTransfer = (operation: Operation): operation is EditableTransfer =>
  operation.type === "tez" || operation.type === "fa1.2" || operation.type === "fa2";

/** How the amount of a transfer is written: its field's label, its unit and its decimals. */
export type AmountRule = {
  readonly label: "Amount" | "Quantity";
  readonly unit: string;
  readonly decimals: number;
};

// Token metadata comes from the indexer. Decimals that are not a small whole number cannot
// scale an amount, so such a token's amount is edited in its smallest units, as the row
// describes it.
const USABLE_DECIMALS = /^\d{1,2}$/;
const PLAIN_NUMBER = /^\d+(?:\.\d+)?$/;

export const amountRule = (transfer: EditableTransfer, token: Token | undefined): AmountRule => {
  if (transfer.type === "tez") {
    return { label: "Amount", unit: TEZ, decimals: TEZ_DECIMALS };
  }
  if (token?.type === "nft") {
    return { label: "Quantity", unit: "", decimals: 0 };
  }
  const decimals = token === undefined ? undefined : tokenDecimals(token);
  return token !== undefined && decimals !== undefined && USABLE_DECIMALS.test(decimals)
    ? { label: "Amount", unit: tokenSymbolSafe(token), decimals: Number(decimals) }
    : { label: "Amount", unit: "", decimals: 0 };
};

// Amounts are whole numbers of the smallest unit, as decimal strings of any length. Moving the
// point on the string keeps every digit, where a float would round a large amount.
const withoutLeadingZeros = (digits: string) => digits.replace(/^0+(?=\d)/, "");

/** The amount as a person writes it: 1.5 for 1500000 mutez. */
export const writtenAmount = (transfer: EditableTransfer, rule: AmountRule): string => {
  const digits = transfer.amount.padStart(rule.decimals + 1, "0");
  const whole = withoutLeadingZeros(digits.slice(0, digits.length - rule.decimals));
  const fraction = digits.slice(digits.length - rule.decimals).replace(/0+$/, "");
  return fraction === "" ? whole : `${whole}.${fraction}`;
};

/** The amount in the smallest unit, for an amount `amountProblem` accepts. */
const smallestUnits = (written: string, rule: AmountRule): string => {
  const [whole = "", fraction = ""] = written.trim().split(".");
  return withoutLeadingZeros(`${whole}${fraction.padEnd(rule.decimals, "0")}`);
};

/**
 * Checks an amount as the send forms do (required, no more decimals than the asset has), and
 * also that it is a plain number above zero: a batch row of nothing is a mistake.
 */
export const amountProblem = (value: string, rule: AmountRule): string | undefined => {
  const written = value.trim();
  const isQuantity = rule.label === "Quantity";
  if (written === "") {
    return `${rule.label} is required`;
  }
  if (!PLAIN_NUMBER.test(written)) {
    return rule.decimals === 0 ? "Enter a whole number" : "Enter a number, like 1.5";
  }
  const fraction = written.split(".")[1] ?? "";
  if (fraction.length > rule.decimals) {
    return rule.decimals === 0
      ? "Enter a whole number"
      : `Please enter a value with up to ${rule.decimals} decimal places`;
  }
  if (/^[0.]+$/.test(written)) {
    return isQuantity ? "Min quantity is 1" : "Enter an amount above 0";
  }
  return undefined;
};

/** An account or contact the recipient field suggests and accepts by name. */
export type KnownAddress = { readonly name: string; readonly pkh: RawPkh };

/** What the recipient field shows for an address: its name if the wallet knows one. */
export const recipientText = (pkh: RawPkh, known: readonly KnownAddress[]): string =>
  known.find(candidate => candidate.pkh === pkh)?.name ?? pkh;

/**
 * The address a person means, by the send form's rules: a known name or address, or any valid
 * address. Undefined for anything else.
 */
export const resolveRecipient = (
  value: string,
  known: readonly KnownAddress[]
): RawPkh | undefined => {
  const written = value.trim();
  const match = known.find(candidate => candidate.name === written || candidate.pkh === written);
  if (match !== undefined) {
    return match.pkh;
  }
  return isAddressValid(written) ? written : undefined;
};

export const RECIPIENT_PROBLEM = "Invalid address or contact name";

export const recipientProblem = (value: string, known: readonly KnownAddress[]) =>
  resolveRecipient(value, known) === undefined ? RECIPIENT_PROBLEM : undefined;

/**
 * The transfer with the new recipient and amount. Everything else, the sender included, stays
 * as it was, so the batch accepts it as the same account's operation.
 */
export const editedTransfer = (
  transfer: EditableTransfer,
  { recipient, amount }: { recipient: RawPkh; amount: string },
  rule: AmountRule
): EditableTransfer => ({
  ...transfer,
  recipient: parsePkh(recipient),
  amount: smallestUnits(amount, rule),
});
