import { type BigNumber } from "bignumber.js";

import { type AddressValue, isRecord, pairLeaves, readAddressValue, readNat } from "./micheline";

export type TokenMovement = {
  readonly kind: "fa1.2" | "fa2";
  readonly contract: string;
  readonly tokenId: string;
  readonly from: AddressValue;
  readonly to: AddressValue;
  readonly amount: BigNumber;
};

// FA2: a list of `Pair from [Pair to (Pair token_id amount), ...]`.
const readFa2Transfers = (contract: string, value: unknown[]): TokenMovement[] | undefined => {
  const movements: TokenMovement[] = [];
  for (const item of value) {
    const parts = isRecord(item) && item["prim"] === "Pair" ? item["args"] : item;
    if (!Array.isArray(parts) || parts.length !== 2 || !Array.isArray(parts[1])) {
      return undefined;
    }
    const from = readAddressValue(parts[0]);
    for (const transfer of parts[1]) {
      const leaves = pairLeaves(transfer);
      if (leaves?.length !== 3) {
        return undefined;
      }
      const to = readAddressValue(leaves[0]);
      const tokenId = readNat(leaves[1]);
      const amount = readNat(leaves[2]);
      if (from === undefined || to === undefined || tokenId === undefined || amount === undefined) {
        return undefined;
      }
      movements.push({ kind: "fa2", contract, tokenId: tokenId.toFixed(), from, to, amount });
    }
  }
  return movements;
};

// FA1.2: `Pair from (Pair to value)`.
const readFa12Transfer = (contract: string, value: unknown): TokenMovement[] | undefined => {
  const leaves = pairLeaves(value);
  if (leaves?.length !== 3) {
    return undefined;
  }
  const from = readAddressValue(leaves[0]);
  const to = readAddressValue(leaves[1]);
  const amount = readNat(leaves[2]);
  if (from === undefined || to === undefined || amount === undefined) {
    return undefined;
  }
  return [{ kind: "fa1.2", contract, tokenId: "0", from, to, amount }];
};

/**
 * The token transfers that a call of a contract's `transfer` entrypoint with `value` asks for.
 * Undefined when the value has neither the FA2 nor the FA1.2 shape: such a `transfer`
 * belongs to something that is not a token.
 */
export const readTokenTransfers = (
  contract: string,
  value: unknown
): TokenMovement[] | undefined => {
  const fa2 = Array.isArray(value) ? readFa2Transfers(contract, value) : undefined;
  return fa2 ?? readFa12Transfer(contract, value);
};
