import {
  TOO_MANY_ATTEMPTS_ERROR,
  createMemoryAttemptStorage,
  decrypt,
  encrypt,
} from "@maroni/crypto";
import { mnemonic1, mnemonic2 } from "@maroni/test-utils";

import { configurePasswordAttemptStorage, withPasswordAttempt } from "./passwordAttempts";
import { accountsActions } from "../slices/accounts/accounts";
import { makeStore } from "../store";
import { changeMnemonicPassword } from "../thunks/changeMnemonicPassword";

const password = "the right password";
const WRONG_PASSWORD = "Error decrypting data: Invalid password";

// Each key derivation is 600k PBKDF2 iterations.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

describe("password attempts", () => {
  let storage: ReturnType<typeof createMemoryAttemptStorage>;

  beforeEach(() => {
    storage = createMemoryAttemptStorage();
    configurePasswordAttemptStorage(storage);
  });

  it("counts one wrong password once when a password change has several secrets to open", async () => {
    const store = makeStore();
    store.dispatch(
      accountsActions.setEncryptedSecrets({
        seedPhrases: {
          first: await encrypt(mnemonic1, password),
          second: await encrypt(mnemonic2, password),
        },
        secretKeys: { tz1Key: await encrypt("edsk-secret", password) },
      })
    );

    await expect(
      store.dispatch(changeMnemonicPassword({ currentPassword: "wrong", newPassword: "new one" }))
    ).rejects.toThrow(WRONG_PASSWORD);

    await expect(storage.read()).resolves.toEqual({ failedCount: 1, lockedUntilMs: null });
  });

  it("refuses the third and later submissions, also with the right password, until the wait is over", async () => {
    const encrypted = await encrypt(mnemonic1, password);
    const unlock = async (attempt: string) =>
      withPasswordAttempt(async () => decrypt(encrypted, attempt));

    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(unlock("wrong")).rejects.toThrow(WRONG_PASSWORD);
    }
    await expect(unlock(password)).rejects.toThrow(TOO_MANY_ATTEMPTS_ERROR);

    // A minute later the next attempt is accepted, and the right password clears the count.
    const state = await storage.read();
    await storage.write({ ...state, lockedUntilMs: Date.now() - 1 });
    await expect(unlock(password)).resolves.toEqual(mnemonic1);
    await expect(storage.read()).resolves.toEqual({ failedCount: 0, lockedUntilMs: null });
  });

  it("does not count a failure that is not a wrong password", async () => {
    await expect(
      withPasswordAttempt(async () => Promise.reject(new Error("Missing seedphrase")))
    ).rejects.toThrow("Missing seedphrase");

    await expect(storage.read()).resolves.toEqual({ failedCount: 0, lockedUntilMs: null });
  });
});
