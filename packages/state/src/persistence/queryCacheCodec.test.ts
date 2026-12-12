import { NONCE_NAME } from "../utils/localEncryptionKey";
import { decryptSlice, encryptSlice, isEnvelope } from "./cryptoEnvelope";
import { QUERY_CACHE_SLICE, webQueryCacheCodec } from "./queryCacheCodec";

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

  it("reads nothing when the nonce changes while the cache is decrypted", async () => {
    unlock(NONCE);
    const stored = (await webQueryCacheCodec.encode(CACHE)) ?? "";

    const decoding = webQueryCacheCodec.decode(stored);
    unlock(OTHER_NONCE);

    await expect(decoding).resolves.toBeNull();
  });
});
