import { type MnemonicAccount, mockMnemonicAccount, mockSecretKeyAccount } from "@maroni/core";
import {
  TOO_MANY_ATTEMPTS_ERROR,
  createMemoryAttemptStorage,
  decrypt,
  encrypt,
} from "@maroni/crypto";
import type * as CryptoModule from "@maroni/crypto";
import { encryptedMnemonic1, mnemonic1, mnemonic2 } from "@maroni/test-utils";

import { configurePasswordAttemptStorage, withPasswordAttempt } from "./passwordAttempts";
import {
  useGetDecryptedMnemonic,
  useGetSecretKey,
  useValidateMasterPassword,
} from "../hooks/getAccountData";
import { useLoginToWallet } from "../hooks/session";
import { useDeriveMnemonicAccount } from "../hooks/setAccountData";
import { accountsActions } from "../slices/accounts/accounts";
import { type MaroniStore, makeStore } from "../store";
import { act, renderHook } from "../testUtils";
import { changeMnemonicPassword } from "../thunks/changeMnemonicPassword";

// The real decryption, watched, so that a refused submission can be shown not to have tried it.
vi.mock("@maroni/crypto", async () => {
  const actual = await vi.importActual<typeof CryptoModule>("@maroni/crypto");
  return { ...actual, decrypt: vi.fn(actual.decrypt) };
});

const password = "the right password";
const WRONG_PASSWORD = "Error decrypting data: Invalid password";
const MINUTE = 60_000;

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

  it("counts the third wrong password and refuses the fourth submission, also with the right password, until the wait is over", async () => {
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

const mnemonicAccount = mockMnemonicAccount(0);
const secretKeyAccount = mockSecretKeyAccount(1);

// A wallet with one seed phrase and one imported secret key, both under the password "123123123".
const makeWalletStore = (): MaroniStore => {
  const store = makeStore();
  store.dispatch(
    accountsActions.addMnemonicAccounts({
      seedFingerprint: mnemonicAccount.seedFingerPrint,
      accounts: [mnemonicAccount],
      encryptedMnemonic: encryptedMnemonic1,
    })
  );
  store.dispatch(
    accountsActions.addSecretKey({
      pkh: secretKeyAccount.address.pkh,
      encryptedSecretKey: encryptedMnemonic1,
    })
  );
  return store;
};

const credentials = {
  seedPhrases: JSON.stringify({ [mnemonicAccount.seedFingerPrint]: encryptedMnemonic1 }),
  secretKeys: JSON.stringify({ [secretKeyAccount.address.pkh]: encryptedMnemonic1 }),
};

const logIn = async (
  store: MaroniStore,
  defaultAccount: Parameters<typeof useLoginToWallet>[0],
  attempt: string
) => {
  const { result } = renderHook(() => useLoginToWallet(defaultAccount, vi.fn()), { store });
  const login = result.current.handleLogin<MnemonicAccount>();
  await act(async () => login(credentials, { password: attempt }));
};

const validateMasterPassword = async (store: MaroniStore, attempt: string) => {
  const validate = renderHook(() => useValidateMasterPassword(), { store }).result.current;
  if (!validate) {
    throw new Error("The wallet has no password");
  }
  await validate(attempt);
};

// Every place in the wallet that takes the password from the user.
const places: {
  name: string;
  submit: (store: MaroniStore, attempt: string) => Promise<unknown>;
}[] = [
  { name: "validating the master password", submit: validateMasterPassword },
  {
    name: "getting the secret key of a secret-key account",
    submit: async (store, attempt) =>
      renderHook(() => useGetSecretKey(), { store }).result.current(secretKeyAccount, attempt),
  },
  {
    name: "getting the decrypted mnemonic",
    submit: async (store, attempt) =>
      renderHook(() => useGetDecryptedMnemonic(), { store }).result.current(
        mnemonicAccount,
        attempt
      ),
  },
  {
    name: "logging in with a mnemonic default account",
    submit: async (store, attempt) =>
      logIn(store, { type: "mnemonic", seedFingerPrint: mnemonicAccount.seedFingerPrint }, attempt),
  },
  {
    name: "logging in with a secret-key default account",
    submit: async (store, attempt) =>
      logIn(store, { type: "secret_key", address: secretKeyAccount.address }, attempt),
  },
  {
    name: "deriving an account",
    submit: async (store, attempt) =>
      renderHook(() => useDeriveMnemonicAccount(), { store }).result.current({
        fingerPrint: mnemonicAccount.seedFingerPrint,
        password: attempt,
        label: "Derived",
      }),
  },
  {
    name: "changing the password",
    submit: async (store, attempt) =>
      store.dispatch(
        changeMnemonicPassword({ currentPassword: attempt, newPassword: "a new password" })
      ),
  },
];

describe.each(places)("password attempts when $name", ({ submit }) => {
  let storage: ReturnType<typeof createMemoryAttemptStorage>;

  beforeEach(() => {
    storage = createMemoryAttemptStorage();
    configurePasswordAttemptStorage(storage);
  });

  it("counts a wrong password once", async () => {
    await storage.write({ failedCount: 1, lockedUntilMs: null });

    await expect(submit(makeWalletStore(), "wrong")).rejects.toThrow(WRONG_PASSWORD);

    await expect(storage.read()).resolves.toEqual({ failedCount: 2, lockedUntilMs: null });
  });

  it("is refused while locked, without trying to decrypt", async () => {
    const locked = { failedCount: 3, lockedUntilMs: Date.now() + MINUTE };
    await storage.write(locked);

    await expect(submit(makeWalletStore(), "123123123")).rejects.toThrow(TOO_MANY_ATTEMPTS_ERROR);

    expect(decrypt).not.toHaveBeenCalled();
    await expect(storage.read()).resolves.toEqual(locked);
  });
});
