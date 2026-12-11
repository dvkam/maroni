import { type MnemonicAccount, mockMnemonicAccount, mockSecretKeyAccount } from "@maroni/core";
import {
  PasswordWaitError,
  WrongPasswordError,
  createMemoryAttemptStorage,
  decrypt,
  encrypt,
} from "@maroni/crypto";
import type * as CryptoModule from "@maroni/crypto";
import { encryptedMnemonic1, mnemonic1, mnemonic2 } from "@maroni/test-utils";

import {
  configurePasswordAttemptStorage,
  withBackupFilePassword,
  withPasswordAttempt,
} from "./passwordAttempts";
import {
  useGetDecryptedMnemonic,
  useGetSecretKey,
  useValidateMasterPassword,
} from "../hooks/getAccountData";
import { type LoginPasswordSource, useLoginToWallet } from "../hooks/session";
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
const MINUTE = 60_000;
const START = Date.parse("2026-01-01T10:00:00.000Z");

// What the user reads.
const WRONG_PASSWORD = "Wrong password.";
const STARTS_ONE_MINUTE = "Wrong password. Too many attempts. Try again in 1 minute.";
const refused = (left: string) =>
  `Too many attempts. Try again in ${left}. The password was not checked.`;

// The error a promise is rejected with.
const failureOf = async (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    value => {
      throw new Error(`Expected a failure, got ${String(value)}`);
    },
    (error: unknown) => error
  );

// Each key derivation is 600k PBKDF2 iterations.
vi.setConfig({ hookTimeout: 30_000, testTimeout: 30_000 });

// Only the date is fake: it stands still unless a test moves it, and timers run as usual.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
});

afterEach(() => {
  vi.useRealTimers();
});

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

  it("announces the wait at the third wrong password and refuses the fourth submission, also with the right password, until the wait is over", async () => {
    const encrypted = await encrypt(mnemonic1, password);
    const unlock = async (attempt: string) =>
      withPasswordAttempt(async () => decrypt(encrypted, attempt));

    await expect(unlock("wrong")).rejects.toThrow(WRONG_PASSWORD);
    await expect(unlock("wrong")).rejects.toThrow(WRONG_PASSWORD);
    const third = await failureOf(unlock("wrong"));
    expect(third).toBeInstanceOf(WrongPasswordError);
    expect(third).toMatchObject({ message: STARTS_ONE_MINUTE, retryAtMs: START + MINUTE });

    vi.mocked(decrypt).mockClear();
    vi.setSystemTime(START + 20_000);
    const fourth = await failureOf(unlock(password));
    expect(fourth).toBeInstanceOf(PasswordWaitError);
    expect(fourth).toMatchObject({ message: refused("40 seconds"), retryAtMs: START + MINUTE });
    expect(decrypt).not.toHaveBeenCalled();

    // Once the minute is over the next attempt is accepted, and the right password clears the count.
    vi.setSystemTime(START + MINUTE);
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
  attempt: string,
  passwordSource: LoginPasswordSource = "storedWallet"
) => {
  const { result } = renderHook(() => useLoginToWallet(defaultAccount, vi.fn(), passwordSource), {
    store,
  });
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

    const failure = await failureOf(submit(makeWalletStore(), "wrong"));

    expect(failure).toBeInstanceOf(WrongPasswordError);
    expect(failure).toMatchObject({ message: WRONG_PASSWORD, retryAtMs: null });
    await expect(storage.read()).resolves.toEqual({ failedCount: 2, lockedUntilMs: null });
  });

  it("says that the wrong password which starts a wait does so, and for how long", async () => {
    await storage.write({ failedCount: 2, lockedUntilMs: null });

    const failure = await failureOf(submit(makeWalletStore(), "wrong"));

    expect(failure).toBeInstanceOf(WrongPasswordError);
    expect(failure).toMatchObject({ message: STARTS_ONE_MINUTE, retryAtMs: START + MINUTE });
    await expect(storage.read()).resolves.toEqual({
      failedCount: 3,
      lockedUntilMs: START + MINUTE,
    });
  });

  it("is refused while locked, with the time left, without trying to decrypt", async () => {
    const locked = { failedCount: 5, lockedUntilMs: START + 5 * MINUTE };
    await storage.write(locked);
    vi.setSystemTime(START + MINUTE + 30_000);

    const refusal = await failureOf(submit(makeWalletStore(), "123123123"));

    expect(refusal).toBeInstanceOf(PasswordWaitError);
    expect(refusal).toMatchObject({ message: refused("4 minutes"), retryAtMs: START + 5 * MINUTE });
    expect(decrypt).not.toHaveBeenCalled();
    await expect(storage.read()).resolves.toEqual(locked);
  });
});

describe("the password of a backup file", () => {
  const backupDefaultAccount = {
    type: "mnemonic",
    seedFingerPrint: mnemonicAccount.seedFingerPrint,
  } as const;
  let storage: ReturnType<typeof createMemoryAttemptStorage>;

  beforeEach(() => {
    storage = createMemoryAttemptStorage();
    configurePasswordAttemptStorage(storage);
  });

  it("is said to be wrong without counting against the stored wallet", async () => {
    const counted = { failedCount: 2, lockedUntilMs: null };
    await storage.write(counted);

    for (let attempt = 0; attempt < 3; attempt++) {
      const failure = await failureOf(
        logIn(makeWalletStore(), backupDefaultAccount, "wrong", "backupFile")
      );
      expect(failure).toBeInstanceOf(WrongPasswordError);
      expect(failure).toMatchObject({ message: WRONG_PASSWORD, retryAtMs: null });
    }

    await expect(storage.read()).resolves.toEqual(counted);
  });

  it("is checked while the stored wallet waits, and leaves its wait alone", async () => {
    const locked = { failedCount: 5, lockedUntilMs: START + 5 * MINUTE };
    await storage.write(locked);
    const setupPersistence = vi.fn();
    const { result } = renderHook(
      () => useLoginToWallet(backupDefaultAccount, setupPersistence, "backupFile"),
      { store: makeWalletStore() }
    );

    await act(async () =>
      result.current.handleLogin<MnemonicAccount>()(credentials, { password: "123123123" })
    );

    expect(setupPersistence).toHaveBeenCalledWith(mnemonic1);
    await expect(storage.read()).resolves.toEqual(locked);
  });

  it("passes on a failure that is not about the password", async () => {
    await expect(
      withBackupFilePassword(async () => Promise.reject(new Error("Invalid backup file.")))
    ).rejects.toThrow("Invalid backup file.");
  });
});
