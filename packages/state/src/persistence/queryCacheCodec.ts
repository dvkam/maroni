import { type QueryCacheCodec } from "../queries/persistence";
import { getUserNonce } from "../utils/localEncryptionKey";
import { decryptSlice, encryptSlice } from "./cryptoEnvelope";

// A slice name of its own, apart from the state's `root.*` and `accounts.*`, so the cache never
// opens as a state slice or the other way round.
export const QUERY_CACHE_SLICE = "queryCache";

/**
 * Encrypts the web client's query cache (balances, tokens, history) with the nonce of the
 * unlocked tab (./cryptoEnvelope.ts, ../utils/localEncryptionKey.ts).
 *
 * The nonce is read on every call and nothing derived from it is kept: a tab that locks, or whose
 * nonce changes, while a call runs neither writes with the old nonce nor reads with it. Without a
 * nonce it writes nothing and reads nothing back.
 */
export const webQueryCacheCodec: QueryCacheCodec = {
  encode: async text => {
    const nonce = getUserNonce();
    if (!nonce) {
      return null;
    }
    const envelope = await encryptSlice(QUERY_CACHE_SLICE, text, nonce);
    // The tab locked or changed its key while this was encrypted.
    return getUserNonce() === nonce ? envelope : null;
  },
  // A plain cache left by an older version, one encrypted with another nonce and one that was
  // changed all fail to decrypt, and are removed rather than read.
  decode: async stored => {
    const nonce = getUserNonce();
    if (!nonce) {
      return null;
    }
    try {
      const text = await decryptSlice(QUERY_CACHE_SLICE, stored, nonce);
      return getUserNonce() === nonce ? text : null;
    } catch {
      return null;
    }
  },
};
