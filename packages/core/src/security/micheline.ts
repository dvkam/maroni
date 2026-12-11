import { encodeAddress } from "@taquito/utils";
import { BigNumber } from "bignumber.js";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The fields of a pair, in order. Michelson accepts `Pair a (Pair b c)`, `Pair a b c` and
 * `{ a; b; c }` for the same value, and whoever builds a parameter picks the notation.
 */
export const pairLeaves = (expression: unknown): unknown[] => {
  if (Array.isArray(expression)) {
    return expression.flatMap(pairLeaves);
  }
  if (isRecord(expression) && expression["prim"] === "Pair" && Array.isArray(expression["args"])) {
    return expression["args"].flatMap(pairLeaves);
  }
  return [expression];
};

// 1 tag byte and 20 hash bytes for an implicit account, or 0x01, 20 hash bytes and a padding
// byte for a contract. A contract address may be followed by an entrypoint name.
const ADDRESS_HEX_LENGTH = 44;

/** Reads an address given as text or in its binary form. */
export const readAddress = (leaf: unknown): string | undefined => {
  if (!isRecord(leaf)) {
    return undefined;
  }
  const { string: text, bytes } = leaf;
  if (typeof text === "string") {
    // "KT1...%entrypoint" names an entrypoint of the contract.
    return text.split("%")[0];
  }
  if (typeof bytes === "string" && bytes.length >= ADDRESS_HEX_LENGTH) {
    try {
      return encodeAddress(bytes.slice(0, ADDRESS_HEX_LENGTH));
    } catch {
      return undefined;
    }
  }
  return undefined;
};

const ADDRESS_TEXT = /^(?:tz[1-4]|KT1|sr1)[1-9A-HJ-NP-Za-km-z]{33}(?:%|$)/;

/** Every address that appears anywhere in a Micheline value, however deeply nested. */
export const collectAddresses = (expression: unknown): string[] => {
  if (Array.isArray(expression)) {
    return expression.flatMap(collectAddresses);
  }
  if (!isRecord(expression)) {
    return [];
  }
  if (Array.isArray(expression["args"])) {
    return expression["args"].flatMap(collectAddresses);
  }
  const { string: text } = expression;
  if (typeof text === "string" && !ADDRESS_TEXT.test(text)) {
    return [];
  }
  const address = readAddress(expression);
  return address === undefined ? [] : [address];
};

export const readNat = (leaf: unknown): BigNumber | undefined => {
  if (!isRecord(leaf) || typeof leaf["int"] !== "string") {
    return undefined;
  }
  const value = BigNumber(leaf["int"]);
  return value.isInteger() && !value.isNegative() ? value : undefined;
};
