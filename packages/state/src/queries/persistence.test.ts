import { mockImplicitAccount, transactionFixture } from "@maroni/core";
import { MAINNET } from "@maroni/tezos";
import { type TransactionOperation } from "@maroni/tzkt";
import { type QueryClient, dehydrate } from "@tanstack/react-query";

import { makeQueryClient, setAccountStatesData } from "./cacheHelpers";
import {
  MAX_PERSISTED_OPERATIONS_PAGES,
  QUERY_CACHE_STORAGE_KEY,
  QUERY_CACHE_VERSION,
  type QueryCacheCodec,
  attachQueryPersistence,
  clearAllPersistedQueryCaches,
  clearPersistedQueryCache,
  sanitizeDehydratedState,
  stripSensitiveData,
} from "./persistence";
import { isPersistableQueryKey, queryKeys } from "./queryKeys";
import { type AsyncQueryStorage, createMemoryQueryStorage } from "./storage";

const cacheBalance = (client: QueryClient, balance: number) =>
  setAccountStatesData(client, MAINNET, [
    {
      address: mockImplicitAccount(0).address.pkh,
      balance,
      delegate: null,
      stakedBalance: 0,
      unstakedBalance: 0,
      rollupBonds: 0,
      smartRollupBonds: 0,
    },
  ]);

const balanceIn = (client: QueryClient) =>
  client.getQueryData<Record<string, { balance: number }>>(queryKeys.accountStates(MAINNET))?.[
    mockImplicitAccount(0).address.pkh
  ]?.balance;

describe("query persistence", () => {
  describe("isPersistableQueryKey", () => {
    it("allows server polling and operation keys", () => {
      expect(isPersistableQueryKey(queryKeys.accountStates(MAINNET))).toBe(true);
      expect(isPersistableQueryKey(queryKeys.tokenBalances(MAINNET))).toBe(true);
      expect(isPersistableQueryKey(queryKeys.operations(MAINNET, ["tz1abc"]))).toBe(true);
      expect(isPersistableQueryKey(queryKeys.tokens(MAINNET))).toBe(true);
    });

    it("rejects arbitrary or client-only keys", () => {
      expect(isPersistableQueryKey(["secretKey"])).toBe(false);
      expect(isPersistableQueryKey(["mnemonic"])).toBe(false);
      expect(isPersistableQueryKey([])).toBe(false);
      expect(isPersistableQueryKey([123])).toBe(false);
    });
  });

  describe("stripSensitiveData", () => {
    it("recursively removes sensitive fields while preserving public server state", () => {
      const input = {
        address: "tz1abc",
        balance: 15_000_000,
        secretKey: "edsk-secret",
        nested: {
          mnemonic: "word1 word2",
          passwordHash: "hash",
          encryptedPayload: "cipher",
          accessToken: "tok",
          safeLabel: "Baker A",
        },
        items: [{ id: 1, privateKey: "priv", amount: 500 }],
      };

      expect(stripSensitiveData(input)).toEqual({
        address: "tz1abc",
        balance: 15_000_000,
        nested: {
          safeLabel: "Baker A",
        },
        items: [{ id: 1, amount: 500 }],
      });
    });
  });

  describe("attachQueryPersistence", () => {
    it("persists allowlisted queries and hydrates them into a fresh QueryClient", async () => {
      const storage = createMemoryQueryStorage();
      const account = mockImplicitAccount(0);

      const client1 = makeQueryClient();
      const persistence1 = attachQueryPersistence(client1, { storage, throttleMs: 10 });

      setAccountStatesData(client1, MAINNET, [
        {
          address: account.address.pkh,
          balance: 42_000_000,
          delegate: null,
          stakedBalance: 0,
          unstakedBalance: 0,
          rollupBonds: 0,
          smartRollupBonds: 0,
        },
      ]);
      // Non-allowlisted query must never be persisted
      client1.setQueryData(["walletSecrets"], { mnemonic: "never persist me" });

      await persistence1.persistNow();
      persistence1.unsubscribe();

      const raw = await storage.getItem(QUERY_CACHE_STORAGE_KEY);
      expect(raw).not.toBeNull();
      expect(raw).not.toContain("never persist me");
      expect(raw).not.toContain("walletSecrets");

      const client2 = makeQueryClient();
      const persistence2 = attachQueryPersistence(client2, { storage });
      const hydrated = await persistence2.hydrate();
      persistence2.unsubscribe();

      expect(hydrated).toBe(true);
      const accountStates = client2.getQueryData<Record<string, { balance: number }>>(
        queryKeys.accountStates(MAINNET)
      );
      expect(accountStates?.[account.address.pkh]?.balance).toBe(42_000_000);
      expect(client2.getQueryData(["walletSecrets"])).toBeUndefined();
    });

    it("caps persisted operations pages and excludes negative-ID optimistic entries", async () => {
      const storage = createMemoryQueryStorage();
      const pkh = mockImplicitAccount(0).address.pkh;
      const makeTx = (id: number, hash: string): TransactionOperation =>
        transactionFixture({
          id,
          level: 100 + id,
          hash,
          sender: { address: pkh },
          target: { address: mockImplicitAccount(1).address.pkh },
          amount: 1_000_000,
        });

      const client1 = makeQueryClient();
      const persistence1 = attachQueryPersistence(client1, { storage });

      client1.setQueryData(queryKeys.operations(MAINNET, [pkh]), {
        pages: [
          [makeTx(-999, "opOptimistic"), makeTx(10, "opConfirmed1")],
          [makeTx(9, "opConfirmed2")],
          [makeTx(8, "opConfirmed3")],
          [makeTx(7, "opConfirmed4")],
        ],
        pageParams: [{}, { lastId: 10 }, { lastId: 9 }, { lastId: 8 }],
      });

      await persistence1.persistNow();
      persistence1.unsubscribe();

      const client2 = makeQueryClient();
      const persistence2 = attachQueryPersistence(client2, { storage });
      await persistence2.hydrate();
      persistence2.unsubscribe();

      const restored = client2.getQueryData<{
        pages: TransactionOperation[][];
        pageParams: unknown[];
      }>(queryKeys.operations(MAINNET, [pkh]));

      expect(restored?.pages).toHaveLength(MAX_PERSISTED_OPERATIONS_PAGES);
      expect(restored?.pageParams).toHaveLength(MAX_PERSISTED_OPERATIONS_PAGES);
      expect(restored?.pages[0]?.map(op => op.hash)).toEqual(["opConfirmed1"]);
      expect(restored?.pages[1]?.map(op => op.hash)).toEqual(["opConfirmed2"]);
    });

    it("normalizes ascending polling pages to descending order and drops empty polling pages", async () => {
      const storage = createMemoryQueryStorage();
      const pkh = mockImplicitAccount(0).address.pkh;
      const makeTx = (id: number, hash: string): TransactionOperation =>
        transactionFixture({
          id,
          level: 100 + id,
          hash,
          sender: { address: pkh },
          target: { address: mockImplicitAccount(1).address.pkh },
          amount: 1_000_000,
        });

      const client1 = makeQueryClient();
      const persistence1 = attachQueryPersistence(client1, { storage });

      client1.setQueryData(queryKeys.operations(MAINNET, [pkh]), {
        pages: [[], [makeTx(11, "op11"), makeTx(12, "op12")], [makeTx(10, "op10")]],
        pageParams: [{ lastId: 12, sort: "asc" }, { lastId: 10, sort: "asc" }, {}],
      });

      await persistence1.persistNow();
      persistence1.unsubscribe();

      const client2 = makeQueryClient();
      const persistence2 = attachQueryPersistence(client2, { storage });
      await persistence2.hydrate();
      persistence2.unsubscribe();

      const restored = client2.getQueryData<{
        pages: TransactionOperation[][];
        pageParams: unknown[];
      }>(queryKeys.operations(MAINNET, [pkh]));

      expect(restored?.pages).toHaveLength(2);
      expect(restored?.pages[0]?.map(op => op.id)).toEqual([12, 11]);
      expect(restored?.pages[1]?.map(op => op.id)).toEqual([10]);
    });

    it("rejects expired or mismatched-version caches and removes them", async () => {
      const storage = createMemoryQueryStorage();
      await storage.setItem(
        QUERY_CACHE_STORAGE_KEY,
        JSON.stringify({
          version: 999,
          timestamp: Date.now(),
          state: { queries: [], mutations: [] },
        })
      );

      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage });
      expect(await persistence.hydrate()).toBe(false);
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();

      await storage.setItem(
        QUERY_CACHE_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          timestamp: Date.now() - 10_000,
          state: {
            queries: [
              {
                queryKey: ["conversionRate"],
                queryHash: '["conversionRate"]',
                state: {
                  data: 1.25,
                  dataUpdateCount: 1,
                  dataUpdatedAt: Date.now() - 10_000,
                  error: null,
                  errorUpdateCount: 0,
                  errorUpdatedAt: 0,
                  fetchFailureCount: 0,
                  fetchFailureReason: null,
                  fetchMeta: null,
                  isInvalidated: false,
                  status: "success",
                  fetchStatus: "idle",
                },
              },
            ],
            mutations: [],
          },
        })
      );
      expect(await persistence.hydrate()).toBe(true);

      const expiredPersistence = attachQueryPersistence(makeQueryClient(), {
        storage,
        maxAgeMs: 1_000,
      });
      expect(await expiredPersistence.hydrate()).toBe(false);
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();

      persistence.unsubscribe();
      expiredPersistence.unsubscribe();
    });

    it("clears persisted cache via clearPersistedQueryCache and handles storage errors safely", async () => {
      const storage = createMemoryQueryStorage();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage });

      setAccountStatesData(client, MAINNET, [
        {
          address: mockImplicitAccount(0).address.pkh,
          balance: 1_000_000,
          delegate: null,
          stakedBalance: 0,
          unstakedBalance: 0,
          rollupBonds: 0,
          smartRollupBonds: 0,
        },
      ]);
      await persistence.persistNow();
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).not.toBeNull();

      await clearPersistedQueryCache(client);
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();

      const failingStorage: AsyncQueryStorage = {
        getItem: vi.fn().mockRejectedValue(new Error("read failed")),
        setItem: vi.fn().mockRejectedValue(new Error("write failed")),
        removeItem: vi.fn().mockRejectedValue(new Error("remove failed")),
      };
      const failingClient = makeQueryClient();
      const failingPersistence = attachQueryPersistence(failingClient, {
        storage: failingStorage,
      });
      await expect(failingPersistence.hydrate()).resolves.toBe(false);
      await expect(failingPersistence.persistNow()).resolves.toBeUndefined();
      await expect(failingPersistence.clear()).resolves.toBeUndefined();
      failingPersistence.unsubscribe();
    });

    it("does not restore data from a hydration that was still reading when the cache was cleared", async () => {
      const backing = createMemoryQueryStorage();
      const writer = makeQueryClient();
      const writerPersistence = attachQueryPersistence(writer, { storage: backing });
      setAccountStatesData(writer, MAINNET, [
        {
          address: mockImplicitAccount(0).address.pkh,
          balance: 1_000_000,
          delegate: null,
          stakedBalance: 0,
          unstakedBalance: 0,
          rollupBonds: 0,
          smartRollupBonds: 0,
        },
      ]);
      await writerPersistence.persistNow();
      writerPersistence.unsubscribe();

      const { promise: readReleased, resolve: releaseRead } = Promise.withResolvers<void>();
      const storage: AsyncQueryStorage = {
        ...backing,
        getItem: async key => {
          const raw = await backing.getItem(key);
          await readReleased;
          return raw;
        },
      };

      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage });
      const hydration = persistence.hydrate();
      await clearPersistedQueryCache(client);
      releaseRead();

      await expect(hydration).resolves.toBe(false);
      expect(client.getQueryCache().getAll()).toHaveLength(0);
      expect(await backing.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();
    });

    it("clears active query caches and prevents re-persistence on logout", async () => {
      const storage = createMemoryQueryStorage();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage });

      setAccountStatesData(client, MAINNET, [
        {
          address: mockImplicitAccount(0).address.pkh,
          balance: 1_000_000,
          delegate: null,
          stakedBalance: 0,
          unstakedBalance: 0,
          rollupBonds: 0,
          smartRollupBonds: 0,
        },
      ]);
      await persistence.persistNow();
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).not.toBeNull();

      await clearAllPersistedQueryCaches();
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      expect(client.getQueryCache().getAll()).toHaveLength(0);

      // Subsequent pagehide persistNow must not re-write cleared data
      await persistence.persistNow();
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
    });
  });

  describe("codec", () => {
    // Marks what it encodes, and reads only what it marked.
    const markingCodec: QueryCacheCodec = {
      encode: async text => Promise.resolve(`encoded:${text}`),
      decode: async stored =>
        Promise.resolve(stored.startsWith("encoded:") ? stored.slice("encoded:".length) : null),
    };

    // A codec whose encodings finish only when the test says so.
    const heldCodec = () => {
      const held: { text: string; release: () => void }[] = [];
      const codec: QueryCacheCodec = {
        encode: async text => {
          const { promise, resolve } = Promise.withResolvers<void>();
          held.push({ text, release: resolve });
          await promise;
          return `encoded:${text}`;
        },
        decode: markingCodec.decode,
      };
      return { codec, held };
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it("stores exactly the text it stored before without one, and writes it at once", async () => {
      vi.useFakeTimers({ now: new Date("2026-06-01T12:00:00Z"), toFake: ["Date"] });
      const storage = createMemoryQueryStorage();
      const setItem = vi.spyOn(storage, "setItem");
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage });
      cacheBalance(client, 1_000_000);
      client.setQueryData(["walletSecrets"], { mnemonic: "never persist me" });

      // The text persistence.ts wrote before codecs existed.
      const before = JSON.stringify({
        version: QUERY_CACHE_VERSION,
        timestamp: Date.now(),
        state: sanitizeDehydratedState(
          dehydrate(client, {
            shouldDehydrateQuery: query =>
              isPersistableQueryKey(query.queryKey) && query.state.status === "success",
          })
        ),
      });

      const persisting = persistence.persistNow();
      // Nothing is awaited before the write, as before.
      expect(setItem).toHaveBeenCalledExactlyOnceWith(QUERY_CACHE_STORAGE_KEY, before);
      await persisting;

      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBe(before);
      persistence.unsubscribe();
    });

    it("stores what it encodes and hydrates what it decodes", async () => {
      const storage = createMemoryQueryStorage();
      const writer = makeQueryClient();
      const writerPersistence = attachQueryPersistence(writer, { storage, codec: markingCodec });
      cacheBalance(writer, 42_000_000);

      await writerPersistence.persistNow();
      writerPersistence.unsubscribe();

      const stored = await storage.getItem(QUERY_CACHE_STORAGE_KEY);
      expect(stored).toMatch(/^encoded:\{"version":1,/);

      const reader = makeQueryClient();
      const readerPersistence = attachQueryPersistence(reader, { storage, codec: markingCodec });
      await expect(readerPersistence.hydrate()).resolves.toBe(true);
      readerPersistence.unsubscribe();

      expect(balanceIn(reader)).toBe(42_000_000);
    });

    it("leaves what is stored as it is when the codec writes nothing", async () => {
      const storage = createMemoryQueryStorage();
      await storage.setItem(QUERY_CACHE_STORAGE_KEY, "stored earlier");
      const setItem = vi.spyOn(storage, "setItem");
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, {
        storage,
        codec: { ...markingCodec, encode: async () => Promise.resolve(null) },
      });
      cacheBalance(client, 1_000_000);

      await persistence.persistNow();

      expect(setItem).not.toHaveBeenCalled();
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBe("stored earlier");
      persistence.unsubscribe();
    });

    it("writes nothing when encoding fails", async () => {
      const storage = createMemoryQueryStorage();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, {
        storage,
        codec: { ...markingCodec, encode: async () => Promise.reject(new Error("no key")) },
      });
      cacheBalance(client, 1_000_000);

      await expect(persistence.persistNow()).resolves.toBeUndefined();

      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();
    });

    it.each([
      ["cannot decode it", markingCodec.decode],
      ["fails", async () => Promise.reject(new Error("no key"))],
    ])("removes what is stored when the codec %s", async (_name, decode) => {
      const storage = createMemoryQueryStorage();
      // A plain cache: what the app stored without a codec.
      const writer = makeQueryClient();
      const writerPersistence = attachQueryPersistence(writer, { storage });
      cacheBalance(writer, 1_000_000);
      await writerPersistence.persistNow();
      writerPersistence.unsubscribe();

      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, {
        storage,
        codec: { ...markingCodec, decode },
      });

      await expect(persistence.hydrate()).resolves.toBe(false);
      expect(client.getQueryCache().getAll()).toHaveLength(0);
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();
    });

    it("does not write an encoding that was still running when the cache was cleared", async () => {
      const storage = createMemoryQueryStorage();
      const setItem = vi.spyOn(storage, "setItem");
      const { codec, held } = heldCodec();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage, codec });
      cacheBalance(client, 1_000_000);

      const persisting = persistence.persistNow();
      await vi.waitFor(() => expect(held).toHaveLength(1));
      await persistence.clear();
      held[0]?.release();
      await persisting;

      expect(setItem).not.toHaveBeenCalled();
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();
    });

    it("does not write an encoding that was still running when persistence was detached", async () => {
      const storage = createMemoryQueryStorage();
      const { codec, held } = heldCodec();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage, codec });
      cacheBalance(client, 1_000_000);

      const persisting = persistence.persistNow();
      await vi.waitFor(() => expect(held).toHaveLength(1));
      await clearAllPersistedQueryCaches();
      held[0]?.release();
      await persisting;

      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
    });

    it.each([
      ["finishes first", [0, 1]],
      ["finishes last", [1, 0]],
    ])("drops an older write once a newer one has started, whether it %s", async (_name, order) => {
      const storage = createMemoryQueryStorage();
      const setItem = vi.spyOn(storage, "setItem");
      const { codec, held } = heldCodec();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage, codec });

      cacheBalance(client, 1);
      const older = persistence.persistNow();
      cacheBalance(client, 2);
      const newer = persistence.persistNow();
      await vi.waitFor(() => expect(held).toHaveLength(2));
      for (const index of order) {
        held[index]?.release();
        await (index === 0 ? older : newer);
      }

      expect(setItem).toHaveBeenCalledTimes(1);
      const reader = makeQueryClient();
      const readerPersistence = attachQueryPersistence(reader, { storage, codec });
      await readerPersistence.hydrate();
      expect(balanceIn(reader)).toBe(2);
      persistence.unsubscribe();
      readerPersistence.unsubscribe();
    });

    it("does not write an older encoding after the cache became empty", async () => {
      const storage = createMemoryQueryStorage();
      const { codec, held } = heldCodec();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, { storage, codec });
      cacheBalance(client, 1);

      const older = persistence.persistNow();
      await vi.waitFor(() => expect(held).toHaveLength(1));
      client.clear();
      await persistence.persistNow();
      held[0]?.release();
      await older;

      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();
    });

    it("does not restore data from a hydration that was still decoding when the cache was cleared", async () => {
      const storage = createMemoryQueryStorage();
      const writer = makeQueryClient();
      const writerPersistence = attachQueryPersistence(writer, { storage, codec: markingCodec });
      cacheBalance(writer, 1_000_000);
      await writerPersistence.persistNow();
      writerPersistence.unsubscribe();

      const { promise: decodeReleased, resolve: releaseDecode } = Promise.withResolvers<void>();
      const decodeStarted = vi.fn();
      const client = makeQueryClient();
      const persistence = attachQueryPersistence(client, {
        storage,
        codec: {
          ...markingCodec,
          decode: async stored => {
            decodeStarted();
            await decodeReleased;
            return markingCodec.decode(stored);
          },
        },
      });

      const hydration = persistence.hydrate();
      await vi.waitFor(() => expect(decodeStarted).toHaveBeenCalled());
      await persistence.clear();
      releaseDecode();

      await expect(hydration).resolves.toBe(false);
      expect(client.getQueryCache().getAll()).toHaveLength(0);
      expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
      persistence.unsubscribe();
    });
  });
});
