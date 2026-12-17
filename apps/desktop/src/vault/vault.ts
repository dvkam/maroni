import { withTimeout } from "@maroni/core";
import { decrypt } from "@maroni/crypto";
import {
  type AsyncQueryStorage,
  type ConversionResult,
  DESKTOP_ACCOUNTS_KEY,
  type MaroniStore,
  type PersistedRecordName,
  type PersistorState,
  type QueryPersistenceHandle,
  type StorePersistor,
  type StoredDesktopWallet,
  type WrappedStorageKey,
  accountsActions,
  attachQueryPersistence,
  changeMnemonicPassword,
  convertEarlierWallet,
  createStorageKey,
  makeQueryCacheCodec,
  openDesktopPersistence,
  readStoredDesktopWallet,
  unwrapStorageKey,
  withPasswordAttempt,
  wrapStorageKey,
} from "@maroni/state";
import { type QueryClient } from "@tanstack/react-query";
import { CustomError } from "@maroni/utils";

/**
 * The desktop app's vault: the one place that holds the storage key the wallet on disk is
 * encrypted with (packages/state/src/persistence/desktopLayout.ts), and the one that decides
 * whether the wallet is locked or open.
 *
 * - The key lives in this closure only, while the wallet is open or a new one is being set up.
 *   It is never written to localStorage, sessionStorage, IndexedDB or the main process; the
 *   storage holds it only wrapped with the password, inside the accounts record.
 * - Storage is read at first use, not at import, so that whoever runs the app (the gallery, a
 *   test) can prepare it first.
 * - Every open puts the wrapped key into the store before persistence starts, so the first write
 *   of the accounts record carries it.
 * - An earlier version's plain wallet is converted (`convertEarlierWallet`) before persistence
 *   starts; a conversion that stopped half way is finished at the next unlock.
 * - When the accounts record cannot be read, the wallet does not open and nothing is written.
 * - The query cache is stored encrypted with the same key, and only while the wallet is open.
 *
 * It locks only by reloading the page (`lock`), which drops everything the page held: when the
 * person locks it, after a while without use, when the computer sleeps or its screen locks
 * (./lockTriggers.ts), and after a restored backup.
 */

/** Which form the lock screen shows: the password of the wallet, or one to be chosen. */
export type VaultForm = "unlock" | "choose";

export type VaultState =
  /**
   * No wallet is stored: onboarding. `passwordChosen` once a new wallet's password is chosen
   * (`create`); its key waits in memory for the first account, which starts persistence.
   */
  | { readonly status: "empty"; readonly passwordChosen: boolean }
  /**
   * A wallet is stored and its password opens it. `notice` says why it locked, once: after the
   * reload that locked it.
   */
  | { readonly status: "locked"; readonly notice: LockNotice | null }
  /** An earlier version's plain wallet, converted when it is opened. */
  | { readonly status: "earlier"; readonly hasPassword: boolean }
  /** The password was right; the wallet is being converted (`encrypting`) or read. */
  | {
      readonly status: "opening";
      readonly form: VaultForm;
      readonly encrypting: boolean;
      /** Why the wallet locked: the lock screen keeps saying so while it opens. */
      readonly notice: LockNotice | null;
    }
  | { readonly status: "open" }
  /** A stored wallet with no wrapped key that can be read, and no plain wallet beside it. */
  | { readonly status: "unreadable" }
  /**
   * The conversion failed, or storage would not take or give what was asked. Nothing was removed.
   * `form` is what to try again with; null when storage could not even be read. `encrypting`
   * when what failed was the encryption of an earlier version's wallet, which the next try goes on
   * with.
   */
  | {
      readonly status: "failed";
      readonly reason: "conversion" | "storage";
      readonly form: VaultForm | null;
      readonly encrypting: boolean;
    }
  /** The accounts record could not be read. The wallet stays closed, and nothing was written. */
  | { readonly status: "failed"; readonly reason: "unreadableRecord" };

/**
 * Why the page locks: the person locked it (`manual`), nothing was used for a while (`idle`), the
 * computer went to sleep or its screen locked (`system`), or a backup was restored (`restored`).
 */
export type LockReason = "manual" | "idle" | "system" | "restored";

/** What the lock screen says about why the wallet locked; a lock by the person says nothing. */
export type LockNotice = Exclude<LockReason, "manual">;

const LOCK_NOTICES: readonly LockNotice[] = ["restored", "idle", "system"];

/** What a password change ended in, when it did not fail. */
export type PasswordChangeOutcome =
  /** Storage holds the new password's copy, read back. */
  | "changed"
  /**
   * The change was reported as failed, but storage kept the new copy: the new password is the
   * one in effect.
   */
  | "newInEffect";

export type Vault = {
  getState: () => VaultState;
  subscribe: (listener: () => void) => () => void;
  /** Opens a locked wallet, or converts an earlier one that has a password. */
  unlock: (password: string) => Promise<void>;
  /**
   * Sets up the password of a new wallet (onboarding), or converts an earlier wallet that has
   * none. A new wallet's key is made now; persistence starts with its first account.
   */
  create: (newPassword: string) => Promise<void>;
  /**
   * Writes what is pending, keeps `reason` for the lock screen, and reloads the page. Only an open
   * wallet locks, and not while storage is paused; a restored backup locks any wallet. A request
   * while a lock is under way does nothing, except that a restored backup's reason is the one
   * kept.
   */
  lock: (reason: LockReason) => Promise<void>;
  /** Whether a lock is under way: the page is about to reload. */
  isLocking: () => boolean;
  /** Includes an unsaved first account held during setup. */
  isLockable: () => boolean;
  /**
   * Stops writing to storage, for a restore or off-boarding that replaces it. Until `resume`,
   * only a restored backup locks. Listeners are told.
   */
  pause: () => void;
  /** Whether storage is paused (`pause`), being replaced or wiped. */
  isPaused: () => boolean;
  /** Writes what is pending now. */
  flush: () => Promise<void>;
  /** Confirms the account is durable, including a new wallet's first account. */
  confirmAccountSave: () => Promise<void>;
  /**
   * Whether `confirmAccountSave` could still succeed on a retry: not while storage is paused or a
   * lock is under way, nor once a new wallet's first opening has failed for good.
   */
  mayRetryAccountSave: () => boolean;
  /** Writes again after `pause`, when what replaced storage failed. Listeners are told. */
  resume: () => void;
  /**
   * Changes the password of the open wallet; resolves once storage holds the new copy and it
   * opens with the new password. See `changePassword` below for what a failure says.
   */
  changePassword: (currentPassword: string, newPassword: string) => Promise<PasswordChangeOutcome>;
};

export type VaultStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export type VaultDependencies = {
  readonly store: MaroniStore;
  readonly queryClient: QueryClient;
  /** Where the wallet is stored: localStorage in the app. Synchronous. */
  readonly storage: VaultStorage;
  /** Where the lock reason waits across the reload: sessionStorage in the app. */
  readonly session: VaultStorage;
  /** Where the encrypted query cache is kept: IndexedDB in the app. */
  readonly queryStorage: () => AsyncQueryStorage;
  readonly reload: () => void;
  /** Tells the person's error log what the vault could not do, or left behind. */
  readonly report: (message: string, error?: unknown) => void;
  /** Adds a page listener; returns its removal. The app's is `window.addEventListener`. */
  readonly onPageHide?: (listener: () => void) => () => void;
  /**
   * How long an open waits for the cached balances and history before it opens without them.
   * Defaults to `QUERY_CACHE_WAIT_MS`.
   */
  readonly queryCacheWaitMs?: number;
};

/** Where `lock` leaves its reason for the next page. */
export const LOCK_REASON_KEY = "maroni:desktop:lock-reason";

// How long `lock` waits for pending writes before it reloads all the same.
const LOCK_FLUSH_LIMIT_MS = 3000;

/** How long an open waits for the cache to be read; a stalled IndexedDB does not hold it up. */
export const QUERY_CACHE_WAIT_MS = 3000;

// How long an open waits for the persistor to read storage. Its start runs unobserved
// (`void start()` in packages/state/src/persistence/persistor.ts): a store listener that throws
// during the hydration would reject it without a word, and the open would wait for ever.
const STORAGE_READ_LIMIT_MS = 15_000;

const NOT_SAVED = "The new password could not be saved. Your password has not changed.";
const NEW_PASSWORD_UNCONFIRMED =
  "Maroni could not tell which password is saved. Try your current password first, and your new one if it is refused.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// A full storage: the browser's quota error.
const isQuotaError = (error: unknown): boolean => {
  const cause = error instanceof Error && error.cause !== undefined ? error.cause : error;
  return cause instanceof DOMException && cause.name === "QuotaExceededError";
};

/** The wrapped key and the secrets the stored accounts record holds, read from its plain fields. */
const readStoredSecrets = (
  storage: VaultStorage
): { storageKey: unknown; seedPhrases: unknown; secretKeys: unknown } | null => {
  const text = storage.getItem(DESKTOP_ACCOUNTS_KEY);
  if (text === null) {
    return null;
  }
  const fields: unknown = JSON.parse(text);
  if (!isRecord(fields)) {
    return null;
  }
  const field = (name: string): unknown => {
    const stored = fields[name];
    return typeof stored === "string" ? JSON.parse(stored) : undefined;
  };
  return {
    storageKey: field("storageKey"),
    seedPhrases: field("seedPhrases"),
    secretKeys: field("secretKeys"),
  };
};

// Waits for the persistor to have read storage. When the accounts record failed, it pauses the
// persistor before its first write can start: it is told synchronously, before it schedules one.
const whenRead = async (persistor: StorePersistor): Promise<readonly PersistedRecordName[]> =>
  new Promise(resolve => {
    let unsubscribe = () => {};
    const check = () => {
      const state: PersistorState = persistor.getState();
      if (!state.bootstrapped) {
        return;
      }
      if (state.failedRecords.includes("accounts")) {
        persistor.pause();
      }
      unsubscribe();
      resolve(state.failedRecords);
    };
    unsubscribe = persistor.subscribe(check);
    check();
  });

export const createVault = (dependencies: VaultDependencies): Vault => {
  const { store, storage, session } = dependencies;
  const listeners = new Set<() => void>();
  let state: VaultState | null = null;
  // The storage key, while the wallet is open or set up.
  let key: string | null = null;
  // A new wallet's key and wrap, until its first account starts persistence.
  let pending: { readonly key: string; readonly wrapped: WrappedStorageKey } | null = null;
  let stopWaitingForAccount: (() => void) | null = null;
  let persistor: StorePersistor | null = null;
  let queryPersistence: QueryPersistenceHandle | null = null;
  let firstAccountOpening: Promise<boolean> | null = null;
  // Whether the opening under way is the encryption of an earlier version's wallet.
  let encrypting = false;
  // The lock under way, until the page reloads, and the reason it keeps.
  let locking: Promise<void> | null = null;
  let lockReason: LockReason = "manual";
  // Storage is being replaced or wiped (`pause`), until `resume`.
  let paused = false;

  const notify = () => listeners.forEach(listener => listener());

  const setState = (next: VaultState) => {
    state = next;
    notify();
  };

  // The form a stored wallet is opened with, from what storage holds now.
  const formOf = (wallet: StoredDesktopWallet): VaultForm =>
    wallet.kind === "earlier" && wallet.passwordCheck === null ? "choose" : "unlock";

  // Reads storage: what it holds decides the state. Null when storage cannot be read.
  const readStorage = (): StoredDesktopWallet | null => {
    try {
      return readStoredDesktopWallet(storage);
    } catch (error) {
      dependencies.report("The wallet stored on this computer could not be read.", error);
      return null;
    }
  };

  const initialState = (): VaultState => {
    let notice: LockNotice | null = null;
    try {
      const reason = session.getItem(LOCK_REASON_KEY);
      notice = LOCK_NOTICES.find(known => known === reason) ?? null;
      session.removeItem(LOCK_REASON_KEY);
    } catch {
      // Without the reason, the lock screen says what it always says.
    }
    const wallet = readStorage();
    if (wallet === null) {
      return { status: "failed", reason: "storage", form: null, encrypting: false };
    }
    switch (wallet.kind) {
      case "none":
        return { status: "empty", passwordChosen: false };
      case "locked":
      case "unfinished":
        return { status: "locked", notice };
      case "earlier":
        return { status: "earlier", hasPassword: wallet.passwordCheck !== null };
      case "unreadable":
        return { status: "unreadable" };
    }
  };

  const current = (): VaultState => {
    state ??= initialState();
    return state;
  };

  // A conversion that left something behind opens all the same; the error log says what.
  const reportConversion = (result: ConversionResult) => {
    if (result.kind === "keptBeside") {
      dependencies.report(
        "A wallet saved by an earlier version of Maroni is stored next to this one. It was left as it is."
      );
    } else if (result.kind === "converted") {
      if (result.plainRootLeft !== null) {
        dependencies.report(
          `Settings saved by an earlier version of Maroni were left unencrypted (${result.plainRootLeft}).`
        );
      }
      if (result.droppedAccountsFields.length > 0) {
        dependencies.report(
          `Parts of the wallet that could not be read were left out: ${result.droppedAccountsFields.join(", ")}.`
        );
      }
      if (result.setAside.length > 0) {
        dependencies.report(
          `Records that could not be read were kept: ${result.setAside.join(", ")}.`
        );
      }
    }
  };

  // Converts what storage holds with this key. On failure the state says so, with the form to
  // try again with, from what storage holds after it.
  const convert = async (newKey: string, wrapped: WrappedStorageKey): Promise<boolean> => {
    try {
      reportConversion(await convertEarlierWallet(storage, newKey, wrapped));
      return true;
    } catch (error) {
      dependencies.report("The wallet could not be encrypted. Nothing was removed.", error);
      const after = readStorage();
      setState({
        status: "failed",
        reason: isQuotaError(error) ? "storage" : "conversion",
        form: after === null ? null : formOf(after),
        encrypting,
      });
      return false;
    }
  };

  const attachQueryCache = async () => {
    queryPersistence = attachQueryPersistence(dependencies.queryClient, {
      storage: dependencies.queryStorage(),
      codec: makeQueryCacheCodec(() => key),
    });
    dependencies.onPageHide?.(() => {
      void queryPersistence?.persistNow();
    });
    // Bounded: an IndexedDB that never answers opens the wallet without its cached data.
    const reading = queryPersistence.hydrate();
    await withTimeout(
      async () => reading,
      dependencies.queryCacheWaitMs ?? QUERY_CACHE_WAIT_MS
    ).catch((error: unknown) => {
      dependencies.report("The cached balances and history were not read in time.", error);
      return false;
    });
  };

  // Starts persistence with the key; resolves to whether the wallet opened.
  const open = async (
    openKey: string,
    wrapped: WrappedStorageKey,
    firstAccount = false
  ): Promise<boolean> => {
    key = openKey;
    // Before persistence starts, on every open: the accounts record is written whole from the
    // store, and only with its wrapped key.
    store.dispatch(accountsActions.setStorageKey(wrapped));
    persistor = openDesktopPersistence(store, openKey, {
      storage,
      onRestoreError: (error, record) => {
        dependencies.report(`The stored ${record} record could not be read.`, error);
      },
    });
    const reading = persistor;
    const failed = await withTimeout(async () => whenRead(reading), STORAGE_READ_LIMIT_MS);
    if (failed.includes("accounts")) {
      key = null;
      setState({ status: "failed", reason: "unreadableRecord" });
      return false;
    }
    await attachQueryCache();
    if (firstAccount) {
      try {
        await persistor.flush({ requireAccounts: true });
      } catch (error) {
        dependencies.report(
          "The new account has not been saved. Retry saving before closing.",
          error
        );
        return true;
      }
    }
    setState({ status: "open" });
    return true;
  };

  // Persistence of a new wallet starts with its first account, with the key chosen before.
  const waitForFirstAccount = () => {
    if (stopWaitingForAccount !== null) {
      return;
    }
    const subscription = store.subscribe(() => {
      const chosen = pending;
      if (chosen === null || store.getState().accounts.items.length === 0) {
        return;
      }
      pending = null;
      stopWaitingForAccount?.();
      stopWaitingForAccount = null;
      firstAccountOpening = open(chosen.key, chosen.wrapped, true);
      notify();
      firstAccountOpening.catch((error: unknown) => {
        dependencies.report("The new wallet could not be saved.", error);
        key = null;
        setState({ status: "failed", reason: "storage", form: null, encrypting: false });
      });
    });
    stopWaitingForAccount = () => subscription.unsubscribe();
  };

  // The current state's form, for a submission on the lock screen.
  const formNow = (): VaultForm | null => {
    const now = current();
    switch (now.status) {
      case "locked":
        return "unlock";
      case "earlier":
        return now.hasPassword ? "unlock" : "choose";
      case "failed":
        return now.reason === "unreadableRecord" ? null : now.form;
      default:
        return null;
    }
  };

  // Whether the state is a failure of the encryption of an earlier wallet.
  const wasEncrypting = () => {
    const now = current();
    return now.status === "failed" && now.reason !== "unreadableRecord" && now.encrypting;
  };

  const noticeNow = (): LockNotice | null => {
    const now = current();
    return now.status === "locked" ? now.notice : null;
  };

  // Runs what follows a right password. Whatever it throws ends in the failed state rather than
  // in an opening that never ends; storage is left as the step left it.
  const settled = async (step: () => Promise<void>) => {
    try {
      await step();
    } catch (error) {
      dependencies.report("The wallet could not be opened.", error);
      key = null;
      persistor?.pause();
      const after = readStorage();
      setState({
        status: "failed",
        reason: "storage",
        form: after === null ? null : formOf(after),
        encrypting,
      });
    }
  };

  // An earlier wallet, under a new key wrapped with the password.
  const convertAndOpen = async (password: string) => {
    const newKey = createStorageKey();
    const wrapped = await wrapStorageKey(newKey, password);
    if (await convert(newKey, wrapped)) {
      await open(newKey, wrapped);
    }
  };

  const unlock = async (password: string) => {
    if (formNow() !== "unlock") {
      throw new CustomError("There is no locked wallet to open.");
    }
    // What storage holds now: a failed conversion may have left it unfinished.
    const wallet = readStorage();
    if (wallet === null) {
      setState({ status: "failed", reason: "storage", form: null, encrypting: false });
      return;
    }
    if (wallet.kind === "locked" || wallet.kind === "unfinished") {
      const openKey = await withPasswordAttempt(async () =>
        unwrapStorageKey(wallet.wrappedKey, password)
      );
      // A conversion that stopped half way is finished without a word, unless it is the encryption
      // of an earlier wallet that failed just before: that one goes on saying what it does.
      encrypting = wallet.kind === "unfinished" && wasEncrypting();
      setState({ status: "opening", form: "unlock", encrypting, notice: noticeNow() });
      await settled(async () => {
        if (wallet.kind === "unfinished" && !(await convert(openKey, wallet.wrappedKey))) {
          return;
        }
        await open(openKey, wallet.wrappedKey);
      });
      return;
    }
    if (wallet.kind === "earlier" && wallet.passwordCheck !== null) {
      const { passwordCheck } = wallet;
      await withPasswordAttempt(async () => decrypt(passwordCheck, password));
      encrypting = true;
      setState({ status: "opening", form: "unlock", encrypting, notice: null });
      await settled(async () => convertAndOpen(password));
      return;
    }
    throw new CustomError("There is no locked wallet to open.");
  };

  const create = async (newPassword: string) => {
    const now = current();
    if (now.status === "empty") {
      const newKey = createStorageKey();
      pending = { key: newKey, wrapped: await wrapStorageKey(newKey, newPassword) };
      waitForFirstAccount();
      setState({ status: "empty", passwordChosen: true });
      return;
    }
    if (formNow() !== "choose") {
      throw new CustomError("This wallet already has a password.");
    }
    encrypting = true;
    setState({ status: "opening", form: "choose", encrypting, notice: null });
    await settled(async () => convertAndOpen(newPassword));
  };

  const lockInProgress = () => locking !== null;

  const lockNow = async () => {
    try {
      await withTimeout(
        async () =>
          Promise.all([persistor?.flush(), queryPersistence?.persistNow()]).then(() => undefined),
        LOCK_FLUSH_LIMIT_MS
      );
    } catch (error) {
      dependencies.report("Changes made just before locking may not have been saved.", error);
    }
    try {
      session.setItem(LOCK_REASON_KEY, lockReason);
    } catch (error) {
      // The lock screen then says what it always says; the reload must happen all the same, for
      // a restore has already written the wallet it opens.
      dependencies.report("The reason for locking could not be kept.", error);
    }
    dependencies.reload();
  };

  const lock = async (reason: LockReason) => {
    if (locking !== null) {
      // The page reloads to the wallet a restore wrote: the lock screen says so.
      if (reason === "restored") {
        lockReason = reason;
      }
      return locking;
    }
    // A wallet being set up, or one the lock screen shows, has nothing to lock; nor has one whose
    // storage is being replaced or wiped, which reloads when that is done. A restored backup has
    // replaced what was stored, in onboarding as in the settings, and opens on the lock screen.
    const hasPendingAccount =
      firstAccountOpening !== null && store.getState().accounts.items.length > 0;
    if (reason !== "restored" && (paused || (current().status !== "open" && !hasPendingAccount))) {
      return;
    }
    lockReason = reason;
    locking = lockNow().catch((error: unknown) => {
      locking = null;
      try {
        session.removeItem(LOCK_REASON_KEY);
      } catch (cleanupError) {
        dependencies.report("The reason for locking could not be cleared.", cleanupError);
      }
      notify();
      throw error;
    });
    notify();
    return locking;
  };

  /**
   * S6 and S14 of the plan: success only once storage holds the new copy and its wrapped key
   * opens with the new password. When the change fails after the new copy was in the store, the
   * thunk puts the old one back; storage is then read again, and what it holds is what the person
   * is told: the old password still works, the new one is in effect, or it cannot be told.
   */
  const changePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<PasswordChangeOutcome> => {
    const running = persistor;
    if (current().status !== "open" || running === null) {
      throw new CustomError("The wallet is not open.");
    }
    const before = store.getState().accounts;
    // The new copy, once the change has put it into the store.
    const attempt: { changed: typeof before | null } = { changed: null };
    try {
      await store.dispatch(
        changeMnemonicPassword({
          currentPassword,
          newPassword,
          confirmSaved: async () => {
            const changed = store.getState().accounts;
            attempt.changed = changed;
            await running.flush();
            const saved = readStoredSecrets(storage);
            if (
              saved === null ||
              !sameJson(saved.storageKey, changed.storageKey) ||
              !sameJson(saved.seedPhrases, changed.seedPhrases) ||
              !sameJson(saved.secretKeys, changed.secretKeys) ||
              changed.storageKey === undefined
            ) {
              throw new CustomError(NOT_SAVED);
            }
            try {
              await unwrapStorageKey(changed.storageKey, newPassword);
            } catch {
              throw new CustomError(NOT_SAVED);
            }
          },
        })
      );
      return "changed";
    } catch (error) {
      const newCopy = attempt.changed;
      if (newCopy === null) {
        // Nothing was changed: a wrong current password, or a secret that did not open.
        throw error;
      }
      // The thunk put the old copy back into the store. What does storage hold now?
      let saved: ReturnType<typeof readStoredSecrets> = null;
      try {
        await running.flush();
        saved = readStoredSecrets(storage);
      } catch (readError) {
        dependencies.report("The stored password could not be read back.", readError);
      }
      if (saved !== null && sameJson(saved.storageKey, before.storageKey)) {
        throw new CustomError(NOT_SAVED);
      }
      if (
        saved !== null &&
        newCopy.storageKey !== undefined &&
        sameJson(saved.storageKey, newCopy.storageKey)
      ) {
        // Storage kept the new copy: the store follows it, so nothing writes the old one over it.
        store.dispatch(
          accountsActions.setEncryptedSecrets({
            seedPhrases: newCopy.seedPhrases,
            secretKeys: newCopy.secretKeys,
            storageKey: newCopy.storageKey,
          })
        );
        return "newInEffect";
      }
      throw new CustomError(NEW_PASSWORD_UNCONFIRMED);
    }
  };

  return {
    getState: current,
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    unlock,
    create,
    lock,
    isLocking: () => locking !== null,
    isLockable: () =>
      current().status === "open" ||
      (firstAccountOpening !== null && store.getState().accounts.items.length > 0),
    pause: () => {
      persistor?.pause();
      paused = true;
      notify();
    },
    isPaused: () => paused,
    flush: async () => {
      await persistor?.flush();
    },
    confirmAccountSave: async () => {
      if (firstAccountOpening !== null && !(await firstAccountOpening)) {
        throw new CustomError("The new wallet could not be opened.");
      }
      if (persistor === null || paused || locking !== null) {
        throw new CustomError("The wallet is not open for saving.");
      }
      await persistor.flush({ requireAccounts: true });
      if (lockInProgress()) {
        throw new CustomError("The wallet is locking.");
      }
      if (current().status === "empty") {
        setState({ status: "open" });
      }
    },
    // An opening that resolved false or rejected left the state failed; every retry would await
    // that same result.
    mayRetryAccountSave: () => !paused && locking === null && current().status !== "failed",
    resume: () => {
      persistor?.persist();
      paused = false;
      notify();
    },
    changePassword,
  };
};
