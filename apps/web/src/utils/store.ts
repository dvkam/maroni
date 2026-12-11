import {
  accountsActions,
  initializePersistence,
  makeStore,
  unlockOrCreateUserNonce,
} from "@maroni/state";

import { persistor, setupPersistor } from "./persistor";
import { startSessionExpiry } from "./sessionExpiry";

// Start with in-memory store without persistence
export const store = makeStore();

/**
 * Enables persistence after authentication. `key` is the decrypted seed phrase or secret key
 * of the account the user logged in with.
 *
 * Throws when the wallet stored in this browser belongs to another key: going on would leave
 * the session without persistence, and what the user does in it would be lost on reload.
 */
export const setupPersistence = async (key: string): Promise<void> => {
  if (persistor) {
    return;
  }
  try {
    const nonce = await unlockOrCreateUserNonce(key);
    const { persistor } = initializePersistence(store, nonce);
    startSessionExpiry();
    setupPersistor(persistor);
    store.dispatch(accountsActions.setDefaultAccount());
  } catch (error) {
    console.error("Failed to initialize persistence:", error);
    throw error;
  }
};
