import { mockLedgerAccount } from "@maroni/core";
import { dispatchTrustedEvent } from "@maroni/test-utils/trustedEvent";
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
  let paused = false;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    isPaused: () => paused,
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
    setPaused: (next: boolean) => {
      paused = next;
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

  it.each(["local", "session", "both"])(
    "locks after inactivity when %s storage refuses unlock writes",
    failing => {
      vi.useFakeTimers();
      // jsdom queues storage events from the test setup before the idle timer starts.
      vi.advanceTimersByTime(1);
      const storages =
        failing === "local"
          ? [localStorage]
          : failing === "session"
            ? [sessionStorage]
            : [localStorage, sessionStorage];
      const restores = storages.map(storage => {
        const setItem = vi.spyOn(storage, "setItem");
        const original = setItem.getMockImplementation();
        setItem.mockImplementation(() => {
          throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        });
        return () => {
          if (original === undefined) {
            setItem.mockRestore();
          } else {
            setItem.mockImplementation(original);
          }
        };
      });
      try {
        const report = vi.fn();
        const vault = settableVault(LOCKED);
        watch(vault, { lockRequests: undefined, report });
        vault.set(OPEN);
        vault.set(OPEN);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(IDLE_LOCK_MS - 1);
        expect(vault.lock).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(vault.lock.mock.calls).toEqual([["idle"]]);
        expect(report).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        restores.forEach(restore => restore());
      }
    }
  );

  it("uses recent input as the deadline and clears every timer when stopped", () => {
    vi.useFakeTimers();
    // The idle watcher must not even open browser storage in the single-window app.
    for (const name of ["localStorage", "sessionStorage"] as const) {
      vi.spyOn(window, name, "get").mockImplementation(() => {
        throw new DOMException("Storage is unavailable.", "SecurityError");
      });
    }
    const vault = settableVault(OPEN);
    const stop = watch(vault, { lockRequests: undefined, report: vi.fn() });
    vi.advanceTimersByTime(14 * 60_000);
    dispatchTrustedEvent(document.body, "keydown", { bubbles: true, cancelable: true });
    vi.advanceTimersByTime(2 * 60_000);
    expect(vault.lock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(13 * 60_000);
    expect(vault.lock.mock.calls).toEqual([["idle"]]);
    expect(vi.getTimerCount()).toBe(0);

    vault.set(LOCKED);
    vault.set(OPEN);
    expect(vi.getTimerCount()).toBe(1);
    dispatchTrustedEvent(document.body, "keydown", { bubbles: true, cancelable: true });
    vi.advanceTimersByTime(1000);
    dispatchTrustedEvent(document.body, "keydown", { bubbles: true, cancelable: true });
    expect(vi.getTimerCount()).toBe(2);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(IDLE_LOCK_MS * 2);
    expect(vault.lock).toHaveBeenCalledTimes(1);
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
  const report = vi.fn();
  watch(opened.vault, { lockRequests: undefined, report });
  await opened.vault.create(PASSWORD);
  expect(startSession).not.toHaveBeenCalled();
  opened.store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
  await vi.waitFor(() => expect(opened.vault.getState()).toEqual(OPEN));
  return { ...opened, report };
};

/** The real idle lock watches: it gave back a stop function, and nothing went wrong. */
const expectWatching = (report: ReturnType<typeof vi.fn>) => {
  expect(vi.mocked(watchIdleLock).mock.results.at(-1)?.value).toEqual(expect.any(Function));
  expect(report).not.toHaveBeenCalled();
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
    const { vault, reload, session, report } = await openNewWallet();

    expect(startSession).toHaveBeenCalledTimes(1);
    expectWatching(report);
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
    const report = vi.fn();
    watch(vault, { lockRequests: undefined, report });
    expect(startSession).not.toHaveBeenCalled();

    await vault.unlock(PASSWORD);

    expect(startSession).toHaveBeenCalledTimes(1);
    expectWatching(report);
    idleOptions().onEnd("idle");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
  });

  it("the conversion of an earlier version's wallet", async () => {
    const { vault, reload, session } = makeVault(await storeEarlierWallet());
    const report = vi.fn();
    watch(vault, { lockRequests: undefined, report });
    expect(vault.getState()).toEqual({ status: "earlier", hasPassword: false });

    await vault.create(PASSWORD);

    expect(vault.getState()).toEqual(OPEN);
    expect(startSession).toHaveBeenCalledTimes(1);
    expectWatching(report);
    idleOptions().onEnd("idle");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
  });
});

describe("while storage is replaced or wiped", () => {
  it("stops the idle lock at pause, so it holds back no event, and starts it again at resume", () => {
    vi.useFakeTimers();
    const vault = settableVault(OPEN);
    watch(vault, { lockRequests: undefined, report: vi.fn() });
    expect(startSession).toHaveBeenCalledTimes(1);

    vault.setPaused(true);
    // As logout does: the idle lock's records go with the rest of the page's storage.
    localStorage.clear();
    sessionStorage.clear();
    const reached = vi.fn();
    document.body.addEventListener("pointerdown", reached, { once: true });
    const event = new Event("pointerdown", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    vi.advanceTimersByTime(IDLE_LOCK_MS * 2);

    expect(reached).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
    expect(vault.lock).not.toHaveBeenCalled();

    vault.setPaused(false);
    expect(startSession).toHaveBeenCalledTimes(2);
    expect(watchIdleLock).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(IDLE_LOCK_MS);
    expect(vault.lock.mock.calls).toEqual([["idle"]]);
  });

  it("lets nothing lock a paused real vault, and locks it by the idle lock again after a rollback", async () => {
    const { vault, store, reload, session } = makeVault();
    const report = vi.fn();
    let request: () => void = () => {};
    watch(vault, {
      lockRequests: {
        onLockRequested: callback => {
          request = callback;
        },
      },
      report,
    });
    await vault.create(PASSWORD);
    store.dispatch(accountsActions.addAccount(LEDGER_ACCOUNT));
    await vi.waitFor(() => expect(vault.getState()).toEqual(OPEN));

    // A restore pauses storage, as off-boarding does: every lock but its own waits.
    vault.pause();
    expect(vault.isPaused()).toBe(true);
    for (const reason of ["manual", "idle", "system"] as const) {
      await vault.lock(reason);
    }
    request();
    expect(reload).not.toHaveBeenCalled();
    expect(vault.isLocking()).toBe(false);

    // The restore failed and was rolled back: the idle lock starts again, and works.
    vi.mocked(startSession).mockClear();
    vault.resume();
    expect(vault.isPaused()).toBe(false);
    expect(startSession).toHaveBeenCalledTimes(1);
    expectWatching(report);
    idleOptions().onEnd("idle");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(session.get(LOCK_REASON_KEY)).toBe("idle");
  });
});
