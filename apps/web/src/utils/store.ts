import {
  accountsActions,
  initializePersistence,
  makeStore,
  unlockOrCreateUserNonce,
} from "@maroni/state";
import { getLogger } from "@maroni/utils";

import { persistor, setupPersistor } from "./persistor";
import { startSessionExpiry } from "./sessionExpiry";

// Start with in-memory store without persistence
export const store = makeStore();

/** Records a stored record that could not be read in the error log. */
export const reportRestoreError = (error: unknown) => {
  getLogger().error("Stored wallet data could not be read.", { error });
};

/**
 * Enables persistence after authentication. `key` is the decrypted seed phrase or secret key
 * of the account the user logged in with.
 *
 * Throws when persistence cannot be set up, for example because the wallet stored in this
 * browser belongs to another key. The in-memory state is cleared first: a wallet that is not
 * being saved must not stay on screen looking usable, and a second attempt must not add to
 * what the first one left behind.
 */
export const setupPersistence = async (key: string): Promise<void> => {
  if (persistor) {
    return;
  }
  try {
    const nonce = await unlockOrCreateUserNonce(key);
    const { persistor } = initializePersistence(store, nonce, undefined, reportRestoreError);
    startSessionExpiry();
    setupPersistor(persistor);
    store.dispatch(accountsActions.setDefaultAccount());
  } catch (error) {
    console.error("Failed to initialize persistence:", error);
    store.dispatch({ type: "RESET_ALL" });
    throw error;
  }
};
