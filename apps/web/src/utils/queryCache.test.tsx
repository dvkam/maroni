import { mockImplicitAccount } from "@maroni/core";
import {
  NONCE_NAME,
  QUERY_CACHE_STORAGE_KEY,
  attachQueryPersistence,
  createMemoryQueryStorage,
  makeQueryClient,
  queryKeys,
  webQueryCacheCodec,
} from "@maroni/state";
import { MAINNET } from "@maroni/tezos";
import { render } from "@testing-library/react";

// Stands in for IndexedDB, which jsdom does not provide.
const storage = vi.hoisted(() => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: vi.fn((key: string) => Promise.resolve(items.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => {
      items.set(key, value);
      return Promise.resolve();
    }),
    removeItem: vi.fn((key: string) => {
      items.delete(key);
      return Promise.resolve();
    }),
  };
});

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  createIndexedDBStorage: () => storage,
}));

const pkh = mockImplicitAccount(0).address.pkh;
const BALANCE = 1_234_567_891;
const TOKEN_NAME = "Plainly Named Token";

// The provider attaches persistence when its module loads and clearing before leaving detaches
// it for good, so each "page" gets freshly loaded modules.
const loadPage = async ({
  unlocked = true,
  nonce = "test-nonce",
}: { unlocked?: boolean; nonce?: string } = {}) => {
  if (unlocked) {
    sessionStorage.setItem(NONCE_NAME, nonce);
  } else {
    sessionStorage.removeItem(NONCE_NAME);
  }
  vi.resetModules();
  const { ReactQueryProvider, queryClient } = await import("../providers/ReactQueryProvider");
  const queryCache = await import("./queryCache");
  const { unmount } = render(<ReactQueryProvider>{null}</ReactQueryProvider>);

  return {
    ...queryCache,
    queryClient,
    unmount,
    cacheBalance: () =>
      queryClient.setQueryData(queryKeys.accountStates(MAINNET), {
        [pkh]: { balance: BALANCE },
      }),
    cacheToken: () =>
      queryClient.setQueryData(queryKeys.tokens(MAINNET), {
        [`KT1:${pkh}`]: { metadata: { name: TOKEN_NAME } },
      }),
  };
};

// The app persists the cache on pagehide, which also fires when the page reloads. The write is
// encrypted first, so it lands a little later.
const hidePage = async () => {
  window.dispatchEvent(new Event("pagehide"));
  await new Promise(resolve => setTimeout(resolve, 0));
};

const storedCache = () => storage.items.get(QUERY_CACHE_STORAGE_KEY);

/** The stored cache as the tab with this nonce reads it, or null when it cannot. */
const readStoredCache = async (nonce = "test-nonce") => {
  const stored = storedCache();
  if (stored === undefined) {
    return null;
  }
  const current = sessionStorage.getItem(NONCE_NAME);
  sessionStorage.setItem(NONCE_NAME, nonce);
  try {
    return await webQueryCacheCodec.decode(stored);
  } finally {
    if (current === null) {
      sessionStorage.removeItem(NONCE_NAME);
    } else {
      sessionStorage.setItem(NONCE_NAME, current);
    }
  }
};

const expectCacheStored = async (nonce = "test-nonce") => {
  await vi.waitFor(async () => expect(await readStoredCache(nonce)).toContain(pkh));
};

// What the version before encryption stored: the cache as plain JSON.
const plainCacheOf = async () => {
  const plain = createMemoryQueryStorage();
  const client = makeQueryClient();
  const persistence = attachQueryPersistence(client, { storage: plain });
  client.setQueryData(queryKeys.accountStates(MAINNET), { [pkh]: { balance: BALANCE } });
  await persistence.persistNow();
  persistence.unsubscribe();
  return (await plain.getItem(QUERY_CACHE_STORAGE_KEY)) ?? "";
};

describe("query cache of a locked wallet", () => {
  afterEach(() => {
    vi.useRealTimers();
    storage.items.clear();
    sessionStorage.clear();
  });

  describe("clearQueryCacheBeforeLeaving", () => {
    it("removes cached wallet data from disk and memory and keeps it off disk while the page unloads", async () => {
      const { clearQueryCacheBeforeLeaving, queryClient, cacheBalance } = await loadPage();
      cacheBalance();
      await hidePage();
      await expectCacheStored();

      await clearQueryCacheBeforeLeaving();

      expect(storage.items.size).toBe(0);
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

      // A refetch can still land before the page is gone; unloading must not persist it.
      cacheBalance();
      await hidePage();
      expect(storage.items.size).toBe(0);
    });

    it("settles when storage fails", async () => {
      const { clearQueryCacheBeforeLeaving } = await loadPage();
      storage.removeItem.mockRejectedValueOnce(new Error("storage unavailable"));

      await expect(clearQueryCacheBeforeLeaving()).resolves.toBeUndefined();
    });

    it("stops waiting for storage that does not respond", async () => {
      const { clearQueryCacheBeforeLeaving } = await loadPage();
      vi.useFakeTimers();
      storage.removeItem.mockReturnValueOnce(new Promise<void>(() => {}));
      const onSettled = vi.fn();

      void clearQueryCacheBeforeLeaving().then(onSettled);

      await vi.advanceTimersByTimeAsync(2999);
      expect(onSettled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onSettled).toHaveBeenCalledTimes(1);
    });
  });

  describe("clearQueryCacheOfLockedWallet", () => {
    it("removes data restored from disk on startup and still caches after the next unlock", async () => {
      const previousPage = await loadPage();
      previousPage.cacheBalance();
      await hidePage();
      previousPage.unmount();
      await expectCacheStored();

      const { clearQueryCacheOfLockedWallet, queryClient, cacheBalance } = await loadPage();
      await vi.waitFor(() => expect(queryClient.getQueryCache().getAll()).toHaveLength(1));

      clearQueryCacheOfLockedWallet();

      await vi.waitFor(() => expect(storage.items.size).toBe(0));
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

      cacheBalance();
      await hidePage();
      await expectCacheStored();
    });
  });

  describe("encryption", () => {
    it("stores an envelope that shows no address, token name or balance", async () => {
      const { cacheBalance, cacheToken, unmount } = await loadPage();
      cacheBalance();
      cacheToken();
      await hidePage();
      await vi.waitFor(async () => expect(await readStoredCache()).toContain(TOKEN_NAME));

      const stored = storedCache() ?? "";
      const envelope: unknown = JSON.parse(stored);
      expect(envelope).toStrictEqual({
        v: 1,
        alg: "hkdf-aes-gcm",
        salt: expect.any(String),
        iv: expect.any(String),
        ct: expect.any(String),
      });
      expect(stored).not.toContain(pkh);
      expect(stored).not.toContain(TOKEN_NAME);
      expect(stored).not.toContain(String(BALANCE));
      unmount();
    });

    it("removes a plain cache left by an older version instead of reading it", async () => {
      const plain = await plainCacheOf();
      expect(plain).toContain(pkh);
      storage.items.set(QUERY_CACHE_STORAGE_KEY, plain);

      const { queryClient, unmount } = await loadPage();

      await vi.waitFor(() => expect(storage.items.size).toBe(0));
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
      unmount();
    });

    it("removes a cache encrypted with another nonce instead of reading it", async () => {
      const otherWallet = await loadPage({ nonce: "other-nonce" });
      otherWallet.cacheBalance();
      await hidePage();
      otherWallet.unmount();
      await expectCacheStored("other-nonce");

      const { queryClient, unmount } = await loadPage({ nonce: "test-nonce" });

      await vi.waitFor(() => expect(storage.items.size).toBe(0));
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
      unmount();
    });

    it("neither writes nor reads the cache without a nonce", async () => {
      const lockedTab = await loadPage({ unlocked: false });
      await vi.waitFor(() => expect(storage.removeItem).toHaveBeenCalled());
      vi.useFakeTimers();

      // Data that changes is written a second later, whatever the tab's state.
      lockedTab.cacheBalance();
      await vi.advanceTimersByTimeAsync(1000);
      window.dispatchEvent(new Event("pagehide"));
      await vi.advanceTimersByTimeAsync(0);

      expect(storage.setItem).not.toHaveBeenCalled();
      expect(storage.getItem).not.toHaveBeenCalled();
      expect(lockedTab.queryClient.getQueryCache().getAll()).toHaveLength(1);
      lockedTab.unmount();
    });
  });

  describe("reopening the wallet in a new locked tab after closing it", () => {
    it("does not hydrate cached wallet data, clears IndexedDB, and does not re-persist on pagehide while locked", async () => {
      const previousTab = await loadPage({ unlocked: true });
      previousTab.cacheBalance();
      await hidePage();
      previousTab.unmount();
      await expectCacheStored();

      // Tab was closed: sessionStorage is empty when the wallet reopens on the lock screen.
      const lockedTab = await loadPage({ unlocked: false });
      await vi.waitFor(() => expect(storage.items.size).toBe(0));
      expect(lockedTab.queryClient.getQueryCache().getAll()).toHaveLength(0);

      // Closing the locked tab must not write anything back to IndexedDB.
      await hidePage();
      expect(storage.items.size).toBe(0);

      // Once the user unlocks in this tab, live data caches and persists again, encrypted with
      // the nonce of that unlock.
      sessionStorage.setItem(NONCE_NAME, "unlocked-nonce");
      lockedTab.cacheBalance();
      await hidePage();
      await expectCacheStored("unlocked-nonce");
      expect(await readStoredCache("test-nonce")).toBeNull();
      lockedTab.unmount();
    });
  });
});
