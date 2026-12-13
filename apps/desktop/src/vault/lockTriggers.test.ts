import { mockLedgerAccount } from "@maroni/core";
import {
  IDLE_LOCK_MS,
  accountsActions,
  createMemoryQueryStorage,
  makePersistedStore,
  makeQueryClient,
  makeStore,
  persistStore,
  startSession,
  watchIdleLock,
} from "@maroni/state";
import type * as MaroniState from "@maroni/state";

import { type LockRequests, watchLockTriggers } from "./lockTriggers";
import {
  LOCK_REASON_KEY,
  type LockReason,
  type VaultState,
  type VaultStorage,
  createVault,
} from "./vault";

// The idle lock itself, watched: these tests see how the vault uses it, not how it counts.
vi.mock("@maroni/state", async importOriginal => {
  const actual = await importOriginal<typeof MaroniState>();
  return {
    ...actual,
    startSession: vi.fn(actual.startSession),
    watchIdleLock: vi.fn(actual.watchIdleLock),
  };
});

// A new wallet's password, an unlock and a conversion each derive a key in 600k PBKDF2 iterations.
vi.setConfig({ testTimeout: 60_000 });

const PASSWORD = "Wallet password 42!";
const LEDGER_ACCOUNT = mockLedgerAccount(1, "Ledger of Alice");

/** A vault whose state a test sets, as the real one changes it. */
const settableVault = (initial: VaultState) => {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    lock: vi.fn((_reason: LockReason) => Promise.resolve()),
    set: (next: VaultState) => {
      state = next;
      listeners.forEach(listener => listener());
    },
  };
};

const LOCKED: VaultState = { status: "locked", notice: null };
const OPENING: VaultState = { status: "opening", form: "unlock", encrypting: false, notice: null };
const OPEN: VaultState = { status: "open" };

/** The options the vault gave the idle lock. */
const idleOptions = () => {
  const options = vi.mocked(watchIdleLock).mock.lastCall?.[0];
  if (options === undefined) {
    throw new Error("The idle lock was not started.");
  }
  return options;
};

let stops: (() => void)[] = [];
const watch = (...args: Parameters<typeof watchLockTriggers>) => {
  const stop = watchLockTriggers(...args);
  stops.push(stop);
  return stop;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(startSession).mockClear();
  vi.mocked(watchIdleLock).mockClear();
});

afterEach(() => {
  // The idle lock watches one window at a time: each test starts with none.
  stops.forEach(stop => stop());
  stops = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the idle lock of an open wallet", () => {
  it("starts when the wallet opens, and locks with the idle reason after 15 minutes without use", () => {
    vi.useFakeTimers();
    const vault = settableVault(LOCKED);
    watch(vault, { lockRequests: undefined, report: vi.fn() });

    vault.set(OPENING);
    expect(startSession).not.toHaveBeenCalled();
    expect(watchIdleLock).not.toHaveBeenCalled();
    vault.set(OPEN);
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(watchIdleLock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(IDLE_LOCK_MS - 1);
    expect(vault.lock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(vault.lock.mock.calls).toEqual([["idle"]]);
  });

  it("starts at once for a wallet that is already open, and only once", () => {
    vi.useFakeTimers();
    const vault = settableVault(OPEN);
    watch(vault, { lockRequests: undefined, report: vi.fn() });

    vault.set(OPEN);

    expect(startSession).toHaveBeenCalledTimes(1);
    expect(watchIdleLock).toHaveBeenCalledTimes(1);
  });

  it("holds the key only while the vault is open", () => {
    const vault = settableVault(OPEN);
    watch(vault, { lockRequests: undefined, report: vi.fn() });
    const { holdsKey } = idleOptions();

    expect(holdsKey?.()).toBe(true);
    vault.set(LOCKED);
    expect(holdsKey?.()).toBe(false);
  });

  it("locks nothing once stopped", () => {
    vi.useFakeTimers();
    const vault = settableVault(OPEN);
    const stop = watch(vault, { lockRequests: undefined, report: vi.fn() });

    stop();
    vi.advanceTimersByTime(IDLE_LOCK_MS);

    expect(vault.lock).not.toHaveBeenCalled();
  });

  it("says so in the error log when it cannot keep the time of the last use", () => {
    for (const storage of [localStorage, sessionStorage]) {
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      });
    }
    const report = vi.fn();
    const vault = settableVault(OPEN);
    watch(vault, { lockRequests: undefined, report });

    expect(report).toHaveBeenCalledWith(
      "Maroni could not store when it was last used, so it will not lock by itself."
    );
  });
});

describe("a lock request from the computer", () => {
  it("locks with the system reason, each time it comes", () => {
    let request: (() => void) | undefined;
    const lockRequests: LockRequests = {
      onLockRequested: callback => {
        request = callback;
      },
    };
    const vault = settableVault(OPEN);
    watch(vault, { lockRequests, report: vi.fn() });

    request?.();
    request?.();

    // Each goes to the vault, which ignores one that comes while a lock is under way.
    expect(vault.lock.mock.calls).toEqual([["system"], ["system"]]);
  });
});

// A synchronous storage over a map, as localStorage is.
const mapStorage = (entries: Map<string, string>): VaultStorage => ({
  getItem: key => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value);
  },
  removeItem: key => {
    entries.delete(key);
  },
});

const makeVault = (entries = new Map<string, string>()) => {
  const session = new Map<string, string>();
  const store = makeStore();
  const reload = vi.fn();
  const vault = createVault({
    store,
    queryClient: makeQueryClient(),
    storage: mapStorage(entries),
    session: mapStorage(session),
    queryStorage: () => createMemoryQueryStorage(),
    reload,
    report: () => {},
  });
  return { vault, store, entries, session, reload };
};

/** A new wallet set up through a vault, with the triggers watching it. */
const openNewWallet = async () => {
  const opened = makeVault();
  watch(opened.vault, { lockRequests: undefined, report: vi.fn() });
  await opened.vault.create(PASSWORD);
  expect(startSession).not.toHaveBeenCalled();
  opened.store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  await vi.waitFor(() => expect(opened.vault.getState()).toEqual(OPEN));
  return opened;
};

// A wallet an earlier version stored: plain records under `persist:*`, a Ledger account only.
const storeEarlierWallet = async () => {
  const entries = new Map<string, string>();
  const store = makePersistedStore({
    getItem: key => Promise.resolve(entries.get(key) ?? null),
    setItem: (key, value) => {
      entries.set(key, value);
      return Promise.resolve();
    },
    removeItem: key => {
      entries.delete(key);
      return Promise.resolve();
    },
  });
  const persistor = persistStore(store);
  await vi.waitFor(() => expect(persistor.getState().bootstrapped).toBe(true));
  store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  await persistor.flush();
  persistor.pause();
  return entries;
};

describe("every way a wallet opens starts the idle lock", () => {
  it("the first account of a new wallet", async () => {
    const { vault, reload, session } = await openNewWallet();

    expect(startSession).toHaveBeenCalledTimes(1);
    expect(idleOptions().holdsKey?.()).toBe(true);
    idleOptions().onEnd("idle");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
    expect(vault.isLocking()).toBe(true);
  });

  it("an unlock", async () => {
    const created = await openNewWallet();
    await created.vault.flush();
    stops.forEach(stop => stop());
    stops = [];
    vi.mocked(startSession).mockClear();
    const { vault, reload, session } = makeVault(created.entries);
    watch(vault, { lockRequests: undefined, report: vi.fn() });
    expect(startSession).not.toHaveBeenCalled();

    await vault.unlock(PASSWORD);

    expect(startSession).toHaveBeenCalledTimes(1);
    idleOptions().onEnd("idle");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
  });

  it("the conversion of an earlier version's wallet", async () => {
    const { vault, reload, session } = makeVault(await storeEarlierWallet());
    watch(vault, { lockRequests: undefined, report: vi.fn() });
    expect(vault.getState()).toEqual({ status: "earlier", hasPassword: false });

    await vault.create(PASSWORD);

    expect(vault.getState()).toEqual(OPEN);
    expect(startSession).toHaveBeenCalledTimes(1);
    idleOptions().onEnd("idle");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
  });
});
