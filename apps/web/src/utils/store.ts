import {
  accountsActions,
  getOrCreateUserNonce,
  initializePersistence,
  makeStore,
} from "@maroni/state";

import { persistor, setupPersistor } from "./persistor";

// Start with in-memory store without persistence
export const store = makeStore();

// Function to enable persistence after authentication
export const setupPersistence = (key: string) => {
  if (persistor) {
    return false;
  }
  try {
    const nonce = getOrCreateUserNonce(key);
    if (!nonce) {
      throw new Error("Failed to create nonce");
    }
    const { persistor } = initializePersistence(store, nonce);
    setupPersistor(persistor);
    store.dispatch(accountsActions.setDefaultAccount());
    return true;
  } catch (error) {
    console.error("Failed to initialize persistence:", error);
    return false;
  }
};
