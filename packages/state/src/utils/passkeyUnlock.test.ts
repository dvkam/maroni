import { mockMnemonicAccount, mockSocialAccount } from "@maroni/core";
import {
  PASSWORD_ATTEMPTS_STORAGE_KEY,
  PasskeyUnlockError,
  WrongPasswordError,
  decrypt,
} from "@maroni/crypto";
import {
  type FakePasskeyAuthenticator,
  createFakePasskeyAuthenticator,
  encryptedMnemonic1,
} from "@maroni/test-utils";

import { NONCE_NAME, WRAPPED_NONCE_KEY, unlockOrCreateUserNonce } from "./localEncryptionKey";
import {
  enablePasskeyUnlock,
  turnOffPasskeyUnlock,
  unlockWithPasskey,
  unlocksWithPassword,
} from "./passkeyUnlock";
import { PASSKEY_UNLOCK_KEY, hasPasskeyUnlock } from "./passkeyUnlockStorage";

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

const reasonOf = async (promise: Promise<unknown>) => {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  );
  return error instanceof PasskeyUnlockError ? error.reason : error;
};

let authenticator: FakePasskeyAuthenticator;
beforeEach(() => {
  sessionStorage.clear();
  authenticator = createFakePasskeyAuthenticator();
});

const enable = async (password = PASSWORD) =>
  enablePasskeyUnlock({ authenticator, accounts, password });

describe("turning passkey unlock on", () => {
  it("seals the tab's key with a passkey after the right password", async () => {
    const nonce = await unlockTab();

    await enable();

    expect(hasPasskeyUnlock()).toBe(true);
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

    expect(unlocksWithPassword(social)).toBe(false);
    expect(unlocksWithPassword(accounts)).toBe(true);
    await expect(
      enablePasskeyUnlock({ authenticator, accounts: social, password: PASSWORD })
    ).rejects.toThrow("works with a wallet that unlocks with a password");
  });

  it("stores nothing when the passkey has no PRF", async () => {
    await unlockTab();
    authenticator.settings.prf = false;

    expect(await reasonOf(enable())).toBe("unsupported");
    expect(hasPasskeyUnlock()).toBe(false);
    // The wallet itself is untouched.
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).not.toBeNull();
  });
});

describe("unlocking with the passkey", () => {
  beforeEach(async () => {
    await unlockTab();
    await enable();
    localStorage.removeItem(PASSWORD_ATTEMPTS_STORAGE_KEY);
    sessionStorage.clear();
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

  it("removes a sealed value that was changed, and never opens it", async () => {
    localStorage.setItem(
      PASSKEY_UNLOCK_KEY,
      tamperSealed(localStorage.getItem(PASSKEY_UNLOCK_KEY) ?? "")
    );

    expect(await reasonOf(unlockWithPasskey(authenticator))).toBe("unreadable");

    expect(hasPasskeyUnlock()).toBe(false);
    expect(authenticator.calls.forget).toHaveLength(1);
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
});

describe("what turns passkey unlock off", () => {
  beforeEach(async () => {
    await unlockTab();
    await enable();
  });

  it("turning it off, without a password, and the passkey manager is told", () => {
    turnOffPasskeyUnlock(authenticator);

    expect(hasPasskeyUnlock()).toBe(false);
    expect(authenticator.calls.forget).toHaveLength(1);
  });

  it("a new key for a new wallet in this browser", async () => {
    localStorage.removeItem(WRAPPED_NONCE_KEY);

    await unlockTab();

    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).not.toBeNull();
    expect(hasPasskeyUnlock()).toBe(false);
  });

  it("not an unlock of the stored wallet with its password", async () => {
    await unlockTab();

    expect(hasPasskeyUnlock()).toBe(true);
  });
});
