import { withTimeout } from "@maroni/core";
import { clearAllPersistedQueryCaches, clearPersistedQueryCache } from "@maroni/state";

import { queryClient } from "../providers/ReactQueryProvider";

// The cached addresses, balances and history are encrypted with the nonce of the unlocked tab
// (../providers/ReactQueryProvider.tsx). They are still deleted when the session ends, so that
// they do not outlive it.

const CLEAR_TIMEOUT = 3000;

/**
 * Wipes the query cache from memory and IndexedDB and stops persisting, so nothing is written
 * back while the page unloads. Only for callers that reload or redirect right afterwards.
 *
 * Never rejects and settles within {@link CLEAR_TIMEOUT}, so locking cannot get stuck on storage.
 */
export const clearQueryCacheBeforeLeaving = async (): Promise<void> => {
  try {
    await withTimeout(clearAllPersistedQueryCaches, CLEAR_TIMEOUT);
  } catch {
    // Locking the wallet matters more than a cache that could not be removed
  }
};

/**
 * Wipes the query cache from memory and IndexedDB but keeps persistence attached, for when the
 * page stays open on the unlock screen and should cache again after the next unlock.
 */
export const clearQueryCacheOfLockedWallet = (): void => {
  queryClient.clear();
  void clearPersistedQueryCache(queryClient);
};
