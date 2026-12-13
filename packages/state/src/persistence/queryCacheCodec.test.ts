import { makeQueryClient } from "../queries/cacheHelpers";
import { QUERY_CACHE_STORAGE_KEY, attachQueryPersistence } from "../queries/persistence";
import { queryKeys } from "../queries/queryKeys";
import { createMemoryQueryStorage } from "../queries/storage";
import { NONCE_NAME } from "../utils/localEncryptionKey";
import { decryptSlice, encryptSlice, isEnvelope } from "./cryptoEnvelope";
import { QUERY_CACHE_SLICE, makeQueryCacheCodec, webQueryCacheCodec } from "./queryCacheCodec";

const NONCE = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
const OTHER_NONCE = "60303ae22b998861bce3b28f33eec1be758a213c86c93c076dbe9f558c11c752";
const CACHE = JSON.stringify({ version: 1, timestamp: 1, state: { queries: [{ tz1abc: 42 }] } });

const unlock = (nonce: string) => sessionStorage.setItem(NONCE_NAME, nonce);

describe("webQueryCacheCodec", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it("encrypts the cache with the tab's nonce under a slice name of its own", async () => {
    unlock(NONCE);

    const stored = await webQueryCacheCodec.encode(CACHE);

    expect(QUERY_CACHE_SLICE).toBe("queryCache");
    expect(stored !== null && isEnvelope(stored)).toBe(true);
    expect(stored).not.toContain("tz1abc");
    await expect(decryptSlice("queryCache", stored ?? "", NONCE)).resolves.toBe(CACHE);
    await expect(webQueryCacheCodec.decode(stored ?? "")).resolves.toBe(CACHE);
  });

  it("writes and reads nothing without a nonce", async () => {
    unlock(NONCE);
    const stored = (await webQueryCacheCodec.encode(CACHE)) ?? "";
    sessionStorage.clear();

    await expect(webQueryCacheCodec.encode(CACHE)).resolves.toBeNull();
    await expect(webQueryCacheCodec.decode(stored)).resolves.toBeNull();
  });

  it.each([
    ["a plain cache", async () => Promise.resolve(CACHE)],
    [
      "a cache encrypted with another nonce",
      async () => encryptSlice("queryCache", CACHE, OTHER_NONCE),
    ],
    ["a state slice", async () => encryptSlice("root.contacts", CACHE, NONCE)],
    ["text that is not JSON", async () => Promise.resolve("not json")],
  ])("cannot read %s", async (_name, stored) => {
    const value = await stored();
    unlock(NONCE);

    await expect(webQueryCacheCodec.decode(value)).resolves.toBeNull();
  });

  it("writes nothing when the tab locks while the cache is encrypted", async () => {
    unlock(NONCE);

    const encoding = webQueryCacheCodec.encode(CACHE);
    sessionStorage.removeItem(NONCE_NAME);

    await expect(encoding).resolves.toBeNull();
  });

  it("writes nothing when the nonce changes while the cache is encrypted", async () => {
    unlock(NONCE);

    const encoding = webQueryCacheCodec.encode(CACHE);
    unlock(OTHER_NONCE);

    await expect(encoding).resolves.toBeNull();
  });

  it("hydrates nothing and removes the cache when the nonce changes while it is decrypted", async () => {
    unlock(NONCE);
    const storage = createMemoryQueryStorage();
    const writer = makeQueryClient();
    const writerPersistence = attachQueryPersistence(writer, {
      storage,
      codec: webQueryCacheCodec,
    });
    writer.setQueryData(queryKeys.accountStates({ name: "mainnet" }), { tz1abc: { balance: 42 } });
    await writerPersistence.persistNow();
    writerPersistence.unsubscribe();
    expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).not.toBeNull();

    // The tab's nonce changes while the cache is being decrypted.
    const subtle = crypto.subtle;
    const decrypt = subtle.decrypt.bind(subtle);
    const changeNonceDuringDecrypt = vi
      .spyOn(subtle, "decrypt")
      .mockImplementationOnce(async (algorithm, key, data) => {
        unlock(OTHER_NONCE);
        return decrypt(algorithm, key, data);
      });

    const reader = makeQueryClient();
    const persistence = attachQueryPersistence(reader, { storage, codec: webQueryCacheCodec });

    await expect(persistence.hydrate()).resolves.toBe(false);
    expect(changeNonceDuringDecrypt).toHaveBeenCalledTimes(1);
    expect(reader.getQueryCache().getAll()).toHaveLength(0);
    expect(await storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
    persistence.unsubscribe();
    changeNonceDuringDecrypt.mockRestore();
  });

  it("reads nothing when the nonce changes while the cache is decrypted", async () => {
    unlock(NONCE);
    const stored = (await webQueryCacheCodec.encode(CACHE)) ?? "";

    const decoding = webQueryCacheCodec.decode(stored);
    unlock(OTHER_NONCE);

    await expect(decoding).resolves.toBeNull();
  });
});

describe("makeQueryCacheCodec", () => {
  // The desktop app's key lives in memory, not in sessionStorage.
  let current: string | null = null;
  const codec = makeQueryCacheCodec(() => current);

  afterEach(() => {
    current = null;
  });

  it("encrypts with the key it is given, read on every call, and never with the tab's nonce", async () => {
    unlock(OTHER_NONCE);
    current = NONCE;

    const stored = (await codec.encode(CACHE)) ?? "";

    await expect(decryptSlice(QUERY_CACHE_SLICE, stored, NONCE)).resolves.toBe(CACHE);
    await expect(codec.decode(stored)).resolves.toBe(CACHE);
    await expect(webQueryCacheCodec.decode(stored)).resolves.toBeNull();
    sessionStorage.clear();
  });

  it("writes and reads nothing without a key, or when the key changes during a call", async () => {
    current = NONCE;
    const stored = (await codec.encode(CACHE)) ?? "";

    current = null;
    await expect(codec.encode(CACHE)).resolves.toBeNull();
    await expect(codec.decode(stored)).resolves.toBeNull();

    current = NONCE;
    const encoding = codec.encode(CACHE);
    const decoding = codec.decode(stored);
    current = OTHER_NONCE;
    await expect(encoding).resolves.toBeNull();
    await expect(decoding).resolves.toBeNull();
  });
});
