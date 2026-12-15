import { retryAccountSave } from "@maroni/components";
import {
  NONCE_NAME,
  PASSWORD_CHANGE_KEY,
  type StorePersistor,
  WRAPPED_NONCE_KEY,
  accountsActions,
  describeSecretsChange,
  initializePersistence,
  makeStore,
  readStoredAccountsRecord,
  unlockOrCreateUserNonceWithWrap,
  watchStoredSecrets,
} from "@maroni/state";
import { CustomError, getLogger } from "@maroni/utils";

import { discardUnsavedNonce } from "./discardUnsavedNonce";
import { lockChangedTab } from "./lockWallet";
import { persistor, setupPersistor } from "./persistor";
import { startTabSession, stopWithSession } from "./sessionExpiry";

// Start with in-memory store without persistence
export const store = makeStore();
let createdNonceWrap: string | null = null;
let initialNonceWrap: string | null = null;
const ACCOUNTS_KEYS = ["maroni:persist:v1:accounts", "persist:accounts"];
const accountsAbsent = () => ACCOUNTS_KEYS.every(key => localStorage.getItem(key) === null);
const NONCE_NOT_SAVED =
  "The wallet could not be saved. Allow this browser to store data and retry.";

// A first save must still have the wrap verified at setup, including one another tab created.
const ensureInitialNonceWrap = (restoreMissing = false) => {
  if (initialNonceWrap === null) {
    return;
  }
  const stored = localStorage.getItem(WRAPPED_NONCE_KEY);
  if (
    restoreMissing &&
    stored === null &&
    accountsAbsent() &&
    localStorage.getItem(NONCE_NAME) === null &&
    localStorage.getItem(WRAPPED_NONCE_KEY) === null
  ) {
    localStorage.setItem(WRAPPED_NONCE_KEY, initialNonceWrap);
    if (localStorage.getItem(WRAPPED_NONCE_KEY) === initialNonceWrap) {
      createdNonceWrap = initialNonceWrap;
    }
  }
  if (localStorage.getItem(WRAPPED_NONCE_KEY) !== initialNonceWrap) {
    throw new CustomError(NONCE_NOT_SAVED);
  }
};

/** Records a stored record that could not be read in the error log. */
export const reportRestoreError = (error: unknown) => {
  getLogger().error("Stored wallet data could not be read.", { error });
};

/**
 * Makes `opened` this tab's persistor. When another tab changes the seed phrases and keys this tab
 * holds, the persistor stops writing and the tab locks, saying why. The watch stops when the
 * session ends.
 */
export const connectPersistor = (opened: StorePersistor): void => {
  setupPersistor(opened);
  stopWithSession(
    watchStoredSecrets(opened, lostChanges => {
      const stored = readStoredAccountsRecord();
      // A wallet removed in another tab needs no reason: this tab opens at the welcome screen.
      void lockChangedTab(
        stored === null
          ? null
          : {
              change: describeSecretsChange(stored, localStorage.getItem(PASSWORD_CHANGE_KEY)),
              lostChanges,
            }
      );
    })
  );
};

/**
 * Opens the stored wallet in this tab with its session key, which this tab's sessionStorage
 * already holds. Every way of unlocking ends here, so a tab looks and locks the same whichever
 * was used. When one of them got here first, the others change nothing.
 *
 * Throws, and leaves the tab locked, when this browser would not store the session: a tab whose
 * idle lock cannot run must not open.
 */
export const openUnlockedWallet = (nonce: string): void => {
  if (persistor) {
    return;
  }
  if (!startTabSession()) {
    sessionStorage.removeItem(NONCE_NAME);
    throw new Error("The session of this tab could not be stored.");
  }
  const { persistor: opened } = initializePersistence(store, nonce, undefined, reportRestoreError);
  connectPersistor(opened);
  store.dispatch(accountsActions.setDefaultAccount());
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
    const firstSave = accountsAbsent();
    const wrapBefore = localStorage.getItem(WRAPPED_NONCE_KEY);
    const createsNonce = wrapBefore === null && localStorage.getItem(NONCE_NAME) === null;
    // Without an accounts record, a stored key this secret does not open is what a first save
    // that failed left behind: nothing can open it, and this setup replaces it.
    const { nonce, wrappedNonce: wrapped } = await unlockOrCreateUserNonceWithWrap(key, {
      replaceUnopenable: firstSave,
    });
    if (firstSave) {
      if (localStorage.getItem(WRAPPED_NONCE_KEY) !== wrapped) {
        throw new CustomError(NONCE_NOT_SAVED);
      }
      initialNonceWrap = wrapped;
    }
    if (createsNonce || (firstSave && wrapped !== wrapBefore)) {
      createdNonceWrap = wrapped;
    }
    openUnlockedWallet(nonce);
  } catch (error) {
    try {
      sessionStorage.removeItem(NONCE_NAME);
    } catch {
      // Denied session storage must not keep the failed account in memory.
    }
    initialNonceWrap = null;
    console.error("Failed to initialize persistence:", error);
    store.dispatch({ type: "RESET_ALL" });
    throw error;
  }
};

/** Holds the submission open until its existing account has been saved. */
export const confirmAccountSave = () =>
  retryAccountSave(
    async () => {
      if (persistor === null) {
        throw new Error("The wallet is not open for saving.");
      }
      ensureInitialNonceWrap(true);
      await persistor.flush({ requireAccounts: true });
      ensureInitialNonceWrap();
      initialNonceWrap = null;
    },
    {
      // An accounts record this tab could not read is never written over, so no retry saves it.
      mayRetry: () =>
        persistor !== null &&
        !persistor.getState().superseded &&
        !persistor.getState().failedRecords.includes("accounts"),
      leaveOutcome:
        initialNonceWrap === null
          ? "Maroni reloads and locks. Your other accounts are still saved; unlock to use them."
          : "Maroni reloads and goes back to the welcome screen. You will need to add this account again.",
    }
  );

/** Leaves a failed account submission without keeping a new, unusable nonce wrapper. */
export const leaveUnsavedAccount = (): void => {
  persistor?.pause();
  try {
    discardUnsavedNonce(createdNonceWrap);
  } catch (error) {
    getLogger().error("The unsaved wallet setup could not be cleared.", { error });
  }
  window.location.reload();
};
