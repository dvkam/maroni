import { mnemonic1, recoveredPhrases, umamiBackup } from "@maroni/test-utils";

import type * as MobileAESModule from "./AES";
import { type EncryptedData } from "../types";

// The mobile AES module must get its attempt-counter storage from its own imports. The real
// AsyncStorage is a native module that cannot load in Node, so the module is replaced by an
// in-memory store. The map lives outside the module registry, so it survives `vi.resetModules()`
// the way AsyncStorage's on-disk data survives an app restart.
const { asyncStorage, disk } = vi.hoisted(() => {
  const entries = new Map<string, string>();
  return {
    disk: entries,
    asyncStorage: {
      getItem: vi.fn(async (key: string) => {
        await Promise.resolve();
        return entries.get(key) ?? null;
      }),
      setItem: vi.fn(async (key: string, value: string) => {
        await Promise.resolve();
        entries.set(key, value);
      }),
      removeItem: vi.fn(async (key: string) => {
        await Promise.resolve();
        entries.delete(key);
      }),
    },
  };
});

vi.mock("@react-native-async-storage/async-storage", () => ({ default: asyncStorage }));

// react-native-quick-crypto is a JSI native module; Node's crypto implements the same calls.
vi.mock("react-native-quick-crypto", async () => {
  const { pbkdf2Sync, webcrypto } = await import("node:crypto");
  return {
    default: {
      getRandomValues: (array: Uint8Array) => webcrypto.getRandomValues(array),
      pbkdf2Sync,
      subtle: webcrypto.subtle,
    },
  };
});

type MobileAES = typeof MobileAESModule;

// A fresh module instance, as after an app restart: nothing carried over except storage.
const loadAES = async (): Promise<MobileAES> => {
  vi.resetModules();
  return import("./AES");
};

const password = "password";
const DECRYPTION_ERROR_MESSAGE = "Error decrypting data: Invalid password";
// Each key derivation is 600k PBKDF2 iterations and a reload re-imports the module graph; on
// CI runners that exceeds the package's 10 s default.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

describe("mobile AES", () => {
  let aes: MobileAES;
  let encrypted: EncryptedData;

  beforeAll(async () => {
    // Nothing in the test environment may provide the storage ambiently: if the module only works
    // because someone assigned a global, the app breaks as soon as that assignment moves.
    if (Reflect.has(globalThis, "AsyncStorage")) {
      throw new Error("The test environment must not define a global AsyncStorage");
    }
    aes = await loadAES();
    encrypted = await aes.encrypt(mnemonic1, password);
  });

  beforeEach(() => {
    disk.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("decrypts what it encrypted without any global AsyncStorage", async () => {
    await expect(aes.decrypt(encrypted, password)).resolves.toEqual(mnemonic1);
    expect(disk.get("passwordAttempts")).toBe("0");
  });

  it("decrypts the v1 backup fixture", async () => {
    for (let i = 0; i < umamiBackup.recoveryPhrases.length; i++) {
      await expect(aes.decrypt(umamiBackup.recoveryPhrases[i]!, password, "V1")).resolves.toEqual(
        recoveredPhrases[i]
      );
    }
  });

  it("records a failed attempt in AsyncStorage", async () => {
    await expect(aes.decrypt(encrypted, "wrong password")).rejects.toThrow(
      DECRYPTION_ERROR_MESSAGE
    );

    expect(disk.get("passwordAttempts")).toBe("1");
    expect(disk.get("failedDecryptTime")).toEqual(expect.any(String));
  });

  it("resets the attempt counter after a successful decryption", async () => {
    await expect(aes.decrypt(encrypted, "wrong password")).rejects.toThrow(
      DECRYPTION_ERROR_MESSAGE
    );
    await expect(aes.decrypt(encrypted, password)).resolves.toEqual(mnemonic1);

    expect(disk.get("passwordAttempts")).toBe("0");
    expect(disk.has("failedDecryptTime")).toBe(false);
  });

  it("locks out after three failures, even for the right password", async () => {
    for (let i = 0; i < 3; i++) {
      await expect(aes.decrypt(encrypted, "wrong password")).rejects.toThrow(
        DECRYPTION_ERROR_MESSAGE
      );
    }

    await expect(aes.decrypt(encrypted, password)).rejects.toThrow(aes.TOO_MANY_ATTEMPTS_ERROR);
  });

  it("keeps the lockout across an app restart and lifts it after five minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T10:00:00.000Z"));
    for (let i = 0; i < 3; i++) {
      await expect(aes.decrypt(encrypted, "wrong password")).rejects.toThrow(
        DECRYPTION_ERROR_MESSAGE
      );
    }

    const restarted = await loadAES();
    vi.setSystemTime(new Date("2026-01-01T10:04:00.000Z"));
    await expect(restarted.decrypt(encrypted, password)).rejects.toThrow(
      restarted.TOO_MANY_ATTEMPTS_ERROR
    );
    expect(disk.get("passwordAttempts")).toBe("3");

    vi.setSystemTime(new Date("2026-01-01T10:05:00.000Z"));
    await expect(restarted.decrypt(encrypted, password)).resolves.toEqual(mnemonic1);
    expect(disk.get("passwordAttempts")).toBe("0");
    expect(disk.has("failedDecryptTime")).toBe(false);
  });
});
