import { truncate } from "@maroni/tezos";

const DAPP_NAME_MAX_LENGTH = 32;

// The name is whatever the dApp says it is: keep it to one plain line.
const plainDappName = (name: string) =>
  name
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim() || "A dApp";

/** A dApp's self-declared name as one plain line of bounded length, safe to show as text. */
export const displayDappName = (name: string) =>
  truncate(plainDappName(name), DAPP_NAME_MAX_LENGTH);

/** A dApp's self-declared name as one plain line, in full, for where the shown name is cut. */
export const fullDappName = plainDappName;
