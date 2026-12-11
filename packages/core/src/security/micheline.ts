import { encodeAddress } from "@taquito/utils";
import { BigNumber } from "bignumber.js";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Real parameters nest a few dozen levels at most. Anything deeper, or larger than a Tezos
// operation can be, is treated as unreadable, so that a crafted value cannot exhaust the stack
// or keep the check busy.
const MAX_NESTING = 256;
const MAX_PARTS = 50_000;

/**
 * The fields of a pair, in order. Michelson accepts `Pair a (Pair b c)`, `Pair a b c` and
 * `{ a; b; c }` for the same value, and whoever builds a parameter picks the notation.
 *
 * Undefined when the pair nests too deeply to be read.
 */
export const pairLeaves = (expression: unknown, depth = 0): unknown[] | undefined => {
  if (depth > MAX_NESTING) {
    return undefined;
  }
  let parts: unknown[] | undefined;
  if (Array.isArray(expression)) {
    parts = expression;
  } else if (
    isRecord(expression) &&
    expression["prim"] === "Pair" &&
    Array.isArray(expression["args"])
  ) {
    parts = expression["args"];
  }
  if (parts === undefined) {
    return [expression];
  }
  const leaves: unknown[] = [];
  for (const part of parts) {
    const inner = pairLeaves(part, depth + 1);
    if (inner === undefined) {
      return undefined;
    }
    for (const leaf of inner) {
      leaves.push(leaf);
    }
  }
  return leaves;
};

/** An address as the chain compares it, which includes the entrypoint it may name. */
export type AddressValue = {
  /** The account or contract: what is shown, and what is compared with known addresses. */
  readonly address: string;
  /**
   * The address and its entrypoint, if that is not the default one. `KT1…%foo` and `KT1…` are
   * different values on chain, so a permission given to one is not taken back from the other.
   */
  readonly key: string;
};

const ADDRESS_TEXT = /^(?:tz[1-5]|KT1|sr1)[1-9A-HJ-NP-Za-km-z]{33}$/;
const ENTRYPOINT = /^[\w.%@]{0,31}$/;
const HEX = /^(?:[0-9a-f]{2})*$/i;

// 0x00, a key type byte and 20 hash bytes for an implicit account, or a type byte, 20 hash bytes
// and a zero padding byte for a contract or rollup. The entrypoint name, if any, follows as
// plain bytes.
const ADDRESS_HEX_LENGTH = 44;
const MAX_ENTRYPOINT_HEX_LENGTH = 62;

const addressValue = (address: string, entrypoint: string): AddressValue | undefined => {
  if (!ADDRESS_TEXT.test(address) || !ENTRYPOINT.test(entrypoint)) {
    return undefined;
  }
  return {
    address,
    key: entrypoint === "" || entrypoint === "default" ? address : `${address}%${entrypoint}`,
  };
};

const addressFromBytes = (bytes: string): AddressValue | undefined => {
  if (
    bytes.length < ADDRESS_HEX_LENGTH ||
    bytes.length > ADDRESS_HEX_LENGTH + MAX_ENTRYPOINT_HEX_LENGTH ||
    !HEX.test(bytes)
  ) {
    return undefined;
  }
  // Every address but an implicit one ends in a padding byte, which has to be zero.
  if (!bytes.startsWith("00") && bytes.slice(ADDRESS_HEX_LENGTH - 2, ADDRESS_HEX_LENGTH) !== "00") {
    return undefined;
  }
  let address: string;
  try {
    address = encodeAddress(bytes.slice(0, ADDRESS_HEX_LENGTH));
  } catch {
    return undefined;
  }
  let entrypoint = "";
  for (let index = ADDRESS_HEX_LENGTH; index < bytes.length; index += 2) {
    entrypoint += String.fromCodePoint(parseInt(bytes.slice(index, index + 2), 16));
  }
  return addressValue(address, entrypoint);
};

/** Reads an address given as text or in its binary form, with the entrypoint it may name. */
export const readAddressValue = (leaf: unknown): AddressValue | undefined => {
  if (!isRecord(leaf)) {
    return undefined;
  }
  const { string: text, bytes } = leaf;
  if (typeof text === "string") {
    const separator = text.indexOf("%");
    return separator === -1
      ? addressValue(text, "")
      : addressValue(text.slice(0, separator), text.slice(separator + 1));
  }
  return typeof bytes === "string" ? addressFromBytes(bytes) : undefined;
};

/** Reads an address given as text or in its binary form, without the entrypoint it may name. */
export const readAddress = (leaf: unknown): string | undefined => readAddressValue(leaf)?.address;

const collectInto = (
  expression: unknown,
  depth: number,
  budget: { parts: number },
  addresses: string[]
): boolean => {
  budget.parts -= 1;
  if (depth > MAX_NESTING || budget.parts < 0) {
    return false;
  }
  let children: unknown[] | undefined;
  if (Array.isArray(expression)) {
    children = expression;
  } else if (isRecord(expression) && Array.isArray(expression["args"])) {
    children = expression["args"];
  }
  if (children === undefined) {
    const address = readAddress(expression);
    if (address !== undefined) {
      addresses.push(address);
    }
    return true;
  }
  return children.every(child => collectInto(child, depth + 1, budget, addresses));
};

/**
 * Every address that appears anywhere in a Micheline value. Undefined when the value is too
 * deep or too large to be read in full.
 */
export const collectAddresses = (expression: unknown): string[] | undefined => {
  const addresses: string[] = [];
  return collectInto(expression, 0, { parts: MAX_PARTS }, addresses) ? addresses : undefined;
};

// A nat is written as decimal digits. 80 of them are far beyond any token amount, and a bound
// keeps a value like "1e9999999", which BigNumber would accept, from being expanded.
const NAT = /^\d{1,80}$/;

export const readNat = (leaf: unknown): BigNumber | undefined => {
  if (!isRecord(leaf)) {
    return undefined;
  }
  const { int } = leaf;
  return typeof int === "string" && NAT.test(int) ? BigNumber(int) : undefined;
};

/**
 * A call of `default` with a `Left` or `Right` value picks a branch of the contract's whole
 * parameter. That branch can be `transfer` or `update_operators` without being named, and which
 * one it is depends on the contract's type, which this app does not look up.
 */
export const isUnnamedEntrypointCall = (entrypoint: unknown, value: unknown): boolean =>
  entrypoint === "default" &&
  isRecord(value) &&
  (value["prim"] === "Left" || value["prim"] === "Right");
