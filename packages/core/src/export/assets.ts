/** The native currency's ticker, as tax tools know it. */
export const TEZ_SYMBOL = "XTZ";

// Names under which a token would pass for tez itself.
const NATIVE_NAMES = new Set(["xtz", "tez", "tezos", "ꜩ"]);

export const isNativeCurrencyName = (text: string): boolean =>
  NATIVE_NAMES.has(text.trim().toLowerCase());

/** A token's identity that no metadata can fake: its contract and token id. */
export const tokenIdentifier = (contract: string, tokenId: string | null): string =>
  `${contract}:${tokenId ?? ""}`;
