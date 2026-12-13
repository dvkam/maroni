import { type QueryCacheCodec } from "../queries/persistence";
import { getUserNonce } from "../utils/localEncryptionKey";
import { decryptSlice, encryptSlice } from "./cryptoEnvelope";

// A slice name of its own, apart from the state's `root.*` and `accounts.*`, so the cache never
// opens as a state slice or the other way round.
export const QUERY_CACHE_SLICE = "queryCache";

/**
 * Encrypts a query cache (balances, tokens, history) with the key `currentKey` returns: the
 * key the stored state is encrypted with, while the wallet is unlocked (./cryptoEnvelope.ts).
 *
 * The key is read on every call and nothing derived from it is kept: a wallet that locks, or
 * whose key changes, while a call runs neither writes with the old key nor reads with it. Without
 * a key it writes nothing and reads nothing back.
 */
export const makeQueryCacheCodec = (currentKey: () => string | null): QueryCacheCodec => ({
  encode: async text => {
    const key = currentKey();
    if (!key) {
      return null;
    }
    const envelope = await encryptSlice(QUERY_CACHE_SLICE, text, key);
    // The wallet locked or changed its key while this was encrypted.
    return currentKey() === key ? envelope : null;
  },
  // A plain cache left by an older version, one encrypted with another key and one that was
  // changed all fail to decrypt, and are removed rather than read.
  decode: async stored => {
    const key = currentKey();
    if (!key) {
      return null;
    }
    try {
      const text = await decryptSlice(QUERY_CACHE_SLICE, stored, key);
      return currentKey() === key ? text : null;
    } catch {
      return null;
    }
  },
});

/** The web client's: the nonce of the unlocked tab (../utils/localEncryptionKey.ts). */
export const webQueryCacheCodec: QueryCacheCodec = makeQueryCacheCodec(getUserNonce);
