import { mockImplicitAccount } from "@maroni/core";
import { NONCE_NAME, queryKeys } from "@maroni/state";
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

// The provider attaches persistence when its module loads and clearing before leaving detaches
// it for good, so each "page" gets freshly loaded modules.
const loadPage = async ({ unlocked = true }: { unlocked?: boolean } = {}) => {
  if (unlocked) {
    sessionStorage.setItem(NONCE_NAME, "test-nonce");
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
        [pkh]: { balance: 1_000_000 },
      }),
  };
};

// The app persists the cache on pagehide, which also fires when the page reloads.
const hidePage = async () => {
  window.dispatchEvent(new Event("pagehide"));
  await new Promise(resolve => setTimeout(resolve, 0));
};

const storedCache = () => [...storage.items.values()].join();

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
      expect(storedCache()).toContain(pkh);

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
      expect(storedCache()).toContain(pkh);

      const { clearQueryCacheOfLockedWallet, queryClient, cacheBalance } = await loadPage();
      await vi.waitFor(() => expect(queryClient.getQueryCache().getAll()).toHaveLength(1));

      clearQueryCacheOfLockedWallet();

      await vi.waitFor(() => expect(storage.items.size).toBe(0));
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

      cacheBalance();
      await hidePage();
      expect(storedCache()).toContain(pkh);
    });
  });

  describe("reopening the wallet in a new locked tab after closing it", () => {
    it("does not hydrate cached wallet data, clears IndexedDB, and does not re-persist on pagehide while locked", async () => {
      const previousTab = await loadPage({ unlocked: true });
      previousTab.cacheBalance();
      await hidePage();
      previousTab.unmount();
      expect(storedCache()).toContain(pkh);

      // Tab was closed: sessionStorage is empty when the wallet reopens on the lock screen.
      const lockedTab = await loadPage({ unlocked: false });
      await vi.waitFor(() => expect(storage.items.size).toBe(0));
      expect(lockedTab.queryClient.getQueryCache().getAll()).toHaveLength(0);

      // Closing the locked tab must not write anything back to IndexedDB.
      await hidePage();
      expect(storage.items.size).toBe(0);

      // Once the user unlocks in this tab, live data caches and persists again.
      sessionStorage.setItem(NONCE_NAME, "unlocked-nonce");
      lockedTab.cacheBalance();
      await hidePage();
      expect(storedCache()).toContain(pkh);
      lockedTab.unmount();
    });
  });
});
