import { type KnownAddress } from "./types";

// The app shows an address as its first five and last five characters. A lookalike made to
// pass at a glance therefore only has to agree on the two characters after the three-character
// prefix (four for "txr1") and on the end. Flagging on two and four keeps the check at least
// as wide as what the user can see; two unrelated addresses agree on that by chance about
// once in 38 billion pairs.
const CHARACTERS_AFTER_PREFIX = 2;
const CHARACTERS_AT_END = 4;

const start = (pkh: string) =>
  pkh.slice(0, (pkh.startsWith("txr1") ? 4 : 3) + CHARACTERS_AFTER_PREFIX);

/**
 * Returns the known address that `recipient` imitates: same beginning and end, different
 * middle. An address that is itself known imitates nothing.
 */
export const findLookalike = (
  recipient: string,
  known: readonly KnownAddress[]
): KnownAddress | undefined => {
  if (known.some(({ pkh }) => pkh === recipient)) {
    return undefined;
  }
  return known.find(
    ({ pkh }) =>
      start(pkh) === start(recipient) &&
      pkh.slice(-CHARACTERS_AT_END) === recipient.slice(-CHARACTERS_AT_END)
  );
};
