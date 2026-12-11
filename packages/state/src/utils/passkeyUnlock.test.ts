import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import {
  PASSWORD_ATTEMPTS_STORAGE_KEY,
  type PasskeyAuthenticator,
  PasskeyUnlockError,
  WrongPasswordError,
  decrypt,
  encrypt,
} from "@maroni/crypto";
import {
  type FakePasskeyAuthenticator,
  createFakePasskeyAuthenticator,
  encryptedMnemonic1,
} from "@maroni/test-utils";

import { NONCE_NAME, WRAPPED_NONCE_KEY, unlockOrCreateUserNonce } from "./localEncryptionKey";
import {
  PasskeyUnlockTurnedOffError,
  enablePasskeyUnlock,
  unlockWithPasskey,
  unlocksWithPassword,
} from "./passkeyUnlock";
import {
  PASSKEY_UNLOCK_KEY,
  hasPasskeyUnlock,
  readPasskeyUnlockGeneration,
  removePasskeyUnlock,
  writePasskeyUnlock,
} from "./passkeyUnlockStorage";
import { WEB_ACCOUNTS_KEY } from "../persistence/webLayout";

// The fixture seed phrase is encrypted with this password.
const PASSWORD = "123123123";
const account = mockMnemonicAccount(0);
const accounts = {
  defaultAccount: account,
  seedPhrases: { [account.seedFingerPrint]: encryptedMnemonic1 },
  secretKeys: {},
};

// The default account's decrypted seed phrase, which the stored nonce is wrapped with. Decrypted
// once: the key derivation is slow on purpose.
let secret: string;
beforeAll(async () => {
  secret = await decrypt(encryptedMnemonic1, PASSWORD);
});

// The accounts record as the web client stores it: what the lock screen checks a password with.
const storeAccounts = (
  seedPhrase: unknown = encryptedMnemonic1,
  defaultAccount: unknown = account
) =>
  localStorage.setItem(
    WEB_ACCOUNTS_KEY,
    JSON.stringify({
      defaultAccount: JSON.stringify(defaultAccount),
      seedPhrases: JSON.stringify({ [account.seedFingerPrint]: seedPhrase }),
    })
  );

// A wallet stored in this browser and unlocked in this tab, as after a password login.
const unlockTab = async () => {
  sessionStorage.clear();
  return unlockOrCreateUserNonce(secret);
};

// Changes the first character of the sealed value, which is in its IV.
const tamperSealed = (stored: string) =>
  stored.replace(
    /("sealed":")(.)/,
    (_match, prefix: string, first: string) => `${prefix}${first === "A" ? "B" : "A"}`
  );

const credentialIdOf = (stored: string | null): unknown => {
  const parsed: unknown = stored === null ? null : JSON.parse(stored);
  return typeof parsed === "object" && parsed !== null
    ? Reflect.get(parsed, "credentialId")
    : undefined;
};

const failureOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  );

const reasonOf = async (promise: Promise<unknown>) => {
  const error = await failureOf(promise);
  return error instanceof PasskeyUnlockError ? error.reason : error;
};

// The browser's signal API, which tells the passkey manager that a passkey is no longer used.
const signalUnknownCredential = vi.fn();
const signalled = () => signalUnknownCredential.mock.calls.map(([options]: unknown[]) => options);

/**
 * The fake authenticator, with something another tab does while one of its prompts is open, as
 * a person who works in two tabs at once.
 */
const whilePrompting = (
  fake: FakePasskeyAuthenticator,
  otherTab: () => void
): PasskeyAuthenticator => ({
  create: async options => {
    const created = await fake.create(options);
    otherTab();
    return created;
  },
  get: async options => {
    const answer = await fake.get(options);
    otherTab();
    return answer;
  },
  forget: fake.forget,
});

let authenticator: FakePasskeyAuthenticator;
beforeEach(() => {
  sessionStorage.clear();
  authenticator = createFakePasskeyAuthenticator();
  vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
  storeAccounts();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const enable = async (password = PASSWORD, using: PasskeyAuthenticator = authenticator) =>
  enablePasskeyUnlock({ authenticator: using, password });

describe("turning passkey unlock on", () => {
  it("seals the tab's key with a passkey after the right password", async () => {
    const nonce = await unlockTab();

    await enable();

    expect(hasPasskeyUnlock()).toBe(true);
    expect(readPasskeyUnlockGeneration()).not.toBeNull();
    expect(authenticator.calls.create).toHaveLength(1);
    // The new tab of a closed one: only localStorage is left.
    sessionStorage.clear();
    await expect(unlockWithPasskey(authenticator)).resolves.toBe(nonce);
  });

  it("refuses a wrong password, counts it, and asks for no passkey", async () => {
    await unlockTab();

    await expect(enable("not the password")).rejects.toBeInstanceOf(WrongPasswordError);

    expect(hasPasskeyUnlock()).toBe(false);
    expect(authenticator.calls.create).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY) ?? "{}")).toMatchObject({
      failedCount: 1,
    });
  });

  // Another tab changed the password; this tab's memory still has the old copy of the secret.
  it("checks the password against the stored wallet, so an old password no longer works", async () => {
    await unlockTab();
    storeAccounts(await encrypt(secret, "the new password"));

    await expect(enable(PASSWORD)).rejects.toBeInstanceOf(WrongPasswordError);
    expect(hasPasskeyUnlock()).toBe(false);

    await enable("the new password");
    expect(hasPasskeyUnlock()).toBe(true);
  });

  it("is refused in a locked tab", async () => {
    await unlockTab();
    sessionStorage.removeItem(NONCE_NAME);

    await expect(enable()).rejects.toThrow("Unlock Maroni with your password");
    expect(authenticator.calls.create).toHaveLength(0);
  });

  it("is refused when the tab holds another key than the stored wallet's", async () => {
    await unlockTab();
    sessionStorage.setItem(NONCE_NAME, "another key");

    await expect(enable()).rejects.toThrow("does not belong to the stored wallet");
    expect(hasPasskeyUnlock()).toBe(false);
  });

  it("is not for a wallet whose lock screen asks for a social sign-in", async () => {
    const social = { defaultAccount: mockSocialAccount(0), seedPhrases: {}, secretKeys: {} };
    await unlockTab();
    storeAccounts(encryptedMnemonic1, mockSocialAccount(0));

    expect(unlocksWithPassword(social)).toBe(false);
    expect(unlocksWithPassword(accounts)).toBe(true);
    await expect(enable()).rejects.toThrow("works with a wallet that unlocks with a password");
  });

  it("stores nothing when the passkey has no PRF", async () => {
    await unlockTab();
    authenticator.settings.prf = false;

    expect(await reasonOf(enable())).toBe("unsupported");
    expect(hasPasskeyUnlock()).toBe(false);
    // The wallet itself is untouched.
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).not.toBeNull();
  });

  describe("while its passkey prompt is open", () => {
    it.each([
      // Lock Maroni and a password change in another tab both remove passkey unlock.
      ["another tab locks or changes the password", () => removePasskeyUnlock()],
      ["another tab turns it on", () => writePasskeyUnlock("another tab's value")],
      ["this tab locks", () => sessionStorage.removeItem(NONCE_NAME)],
      ["the stored wallet is replaced", () => localStorage.setItem(WRAPPED_NONCE_KEY, "another")],
    ])("stores nothing when %s, and reports the new passkey", async (_name, otherTab) => {
      await unlockTab();
      signalUnknownCredential.mockClear();

      const error = await failureOf(enable(PASSWORD, whilePrompting(authenticator, otherTab)));

      expect(error).toBeInstanceOf(Error);
      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY) ?? "").not.toMatch(/"sealed"/);
      // The passkey just created is the only one reported: nothing else was removed here.
      expect(signalled()).toHaveLength(1);
    });

    it("keeps a removal that happened, rather than writing the value back", async () => {
      await unlockTab();

      await failureOf(enable(PASSWORD, whilePrompting(authenticator, removePasskeyUnlock)));

      expect(hasPasskeyUnlock()).toBe(false);
    });
  });

  it("replaces a value that was there, and reports that value's passkey as unused", async () => {
    await unlockTab();
    await enable();
    const previous = localStorage.getItem(PASSKEY_UNLOCK_KEY);
    signalUnknownCredential.mockClear();

    await enable();

    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).not.toBe(previous);
    expect(signalled()).toEqual([{ rpId: "localhost", credentialId: credentialIdOf(previous) }]);
  });
});

describe("unlocking with the passkey", () => {
  beforeEach(async () => {
    await unlockTab();
    await enable();
    localStorage.removeItem(PASSWORD_ATTEMPTS_STORAGE_KEY);
    sessionStorage.clear();
    signalUnknownCredential.mockClear();
  });

  it.each([
    [
      "a cancelled prompt",
      "cancelled",
      () => authenticator.failNextWith(new DOMException("Cancelled.", "NotAllowedError")),
    ],
    [
      "a passkey that did not verify the user",
      "notVerified",
      () => {
        authenticator.settings.verifiesUser = false;
      },
    ],
  ])(
    "keeps passkey unlock and the count of wrong passwords after %s",
    async (_name, reason, set) => {
      set();

      expect(await reasonOf(unlockWithPasskey(authenticator))).toBe(reason);

      expect(hasPasskeyUnlock()).toBe(true);
      expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBeNull();
      expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    }
  );

  it("removes a sealed value that was changed, never opens it, and reports its passkey", async () => {
    const stored = localStorage.getItem(PASSKEY_UNLOCK_KEY);
    localStorage.setItem(PASSKEY_UNLOCK_KEY, tamperSealed(stored ?? ""));

    expect(await reasonOf(unlockWithPasskey(authenticator))).toBe("unreadable");

    expect(hasPasskeyUnlock()).toBe(false);
    expect(signalled()).toEqual([{ rpId: "localhost", credentialId: credentialIdOf(stored) }]);
  });

  it("removes a value of an unknown version before any prompt", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 2 }));

    expect(await reasonOf(unlockWithPasskey(authenticator))).toBe("unreadable");

    expect(hasPasskeyUnlock()).toBe(false);
    expect(authenticator.calls.get).toHaveLength(0);
  });

  it("removes the value once the stored wallet's key is replaced", async () => {
    localStorage.setItem(WRAPPED_NONCE_KEY, "the wrapped key of another wallet");

    expect(await reasonOf(unlockWithPasskey(authenticator))).toBe("unreadable");

    expect(hasPasskeyUnlock()).toBe(false);
  });

  it("does not unlock when another tab turned it off while the prompt was open", async () => {
    const error = await failureOf(
      unlockWithPasskey(whilePrompting(authenticator, removePasskeyUnlock))
    );

    expect(error).toBeInstanceOf(PasskeyUnlockTurnedOffError);
    expect(hasPasskeyUnlock()).toBe(false);
  });

  it("does not unlock with a value another tab replaced while the prompt was open", async () => {
    const error = await failureOf(
      unlockWithPasskey(
        whilePrompting(authenticator, () => writePasskeyUnlock("another tab's value"))
      )
    );

    expect(error).toBeInstanceOf(PasskeyUnlockTurnedOffError);
    // The other tab's value is not the one that was asked for, and stays.
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("another tab's value");
  });

  it("says it is off when it was turned off before the button was pressed", async () => {
    removePasskeyUnlock();

    expect(await failureOf(unlockWithPasskey(authenticator))).toBeInstanceOf(
      PasskeyUnlockTurnedOffError
    );
    expect(authenticator.calls.get).toHaveLength(0);
  });
});

describe("removing passkey unlock", () => {
  beforeEach(async () => {
    await unlockTab();
    await enable();
    signalUnknownCredential.mockClear();
  });

  it("removes the value first, starts a new generation and then tells the passkey manager", () => {
    const stored = localStorage.getItem(PASSKEY_UNLOCK_KEY);
    const generation = readPasskeyUnlockGeneration();
    signalUnknownCredential.mockImplementationOnce(async () => {
      expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
      return Promise.reject(new Error("not supported here"));
    });

    removePasskeyUnlock();

    expect(hasPasskeyUnlock()).toBe(false);
    expect(readPasskeyUnlockGeneration()).not.toBe(generation);
    expect(signalled()).toEqual([{ rpId: "localhost", credentialId: credentialIdOf(stored) }]);
  });

  it("works in a browser without the signal API", () => {
    vi.stubGlobal("PublicKeyCredential", undefined);

    removePasskeyUnlock();

    expect(hasPasskeyUnlock()).toBe(false);
  });

  it("happens when a new key is made for a new wallet in this browser", async () => {
    localStorage.removeItem(WRAPPED_NONCE_KEY);

    await unlockTab();

    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).not.toBeNull();
    expect(hasPasskeyUnlock()).toBe(false);
    expect(signalled()).toHaveLength(1);
  });

  it("does not happen when the stored wallet is unlocked with its password", async () => {
    await unlockTab();

    expect(hasPasskeyUnlock()).toBe(true);
  });
});
