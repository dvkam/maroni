import { mockMnemonicAccount, mockSecretKeyAccount } from "@maroni/core";
import { DECRYPTION_ERROR, PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import { clearSessionKey, clearStorage, readStoredPasswordSecret } from "./session";
import { LEGACY_ACCOUNTS_KEY, WEB_ACCOUNTS_KEY } from "../persistence/webLayout";
import { LAST_USE_KEY, SESSION_GENERATION_KEY } from "../session/idleLock";
import { PASSKEY_UNLOCK_GENERATION_KEY, PASSKEY_UNLOCK_KEY } from "../utils/passkeyUnlockStorage";
import { withPasswordAttempt } from "../utils/passwordAttempts";

// A stored passkey unlock; only its credential id matters to these tests.
const STORED_PASSKEY = JSON.stringify({ v: 1, credentialId: "AAECAw", salt: "", sealed: "" });
const signalUnknownCredential = vi.fn();

beforeEach(() => {
  vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("clearStorage", () => {
  it("forgets the count of wrong passwords along with the wallet", async () => {
    await expect(
      withPasswordAttempt(async () => Promise.reject(new Error(DECRYPTION_ERROR)))
    ).rejects.toThrow("Wrong password.");
    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).not.toBeNull();

    clearStorage();

    expect(localStorage.getItem(PASSWORD_ATTEMPTS_STORAGE_KEY)).toBeNull();
  });

  // The reset of the lock screen ends here (clearStorageWithReload).
  it("turns off passkey unlock along with the wallet, and tells the passkey manager", () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, STORED_PASSKEY);

    clearStorage();

    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_GENERATION_KEY)).toBeNull();
    expect(signalUnknownCredential).toHaveBeenCalledExactlyOnceWith({
      rpId: "localhost",
      credentialId: "AAECAw",
    });
  });

  // Removing the session ends it in every other tab, and the time of the last use goes with it.
  it("removes the shared session and its last use", () => {
    localStorage.setItem(SESSION_GENERATION_KEY, "the session");
    localStorage.setItem(LAST_USE_KEY, "1765620000000");

    clearStorage();

    expect(localStorage.getItem(SESSION_GENERATION_KEY)).toBeNull();
    expect(localStorage.getItem(LAST_USE_KEY)).toBeNull();
  });
});

describe("clearSessionKey", () => {
  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  it("turns off passkey unlock along with the key it opens", () => {
    mockWindowLocation();
    localStorage.setItem(PASSKEY_UNLOCK_KEY, STORED_PASSKEY);
    localStorage.setItem("maroni:nonce:v1", "wrapped key");

    clearSessionKey();

    expect(localStorage.getItem("maroni:nonce:v1")).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe("readStoredPasswordSecret", () => {
  const encrypted = { iv: "iv", salt: "salt", data: "data" };

  it("reads the default account's seed phrase from the stored record", () => {
    const account = mockMnemonicAccount(0);
    localStorage.setItem(
      WEB_ACCOUNTS_KEY,
      JSON.stringify({
        defaultAccount: JSON.stringify(account),
        seedPhrases: JSON.stringify({ [account.seedFingerPrint]: encrypted }),
      })
    );

    expect(readStoredPasswordSecret()).toEqual(encrypted);
  });

  it("reads the default account's secret key, also from the older layout", () => {
    const account = mockSecretKeyAccount(0);
    localStorage.setItem(
      LEGACY_ACCOUNTS_KEY,
      JSON.stringify({
        defaultAccount: JSON.stringify(account),
        secretKeys: JSON.stringify({ [account.address.pkh]: encrypted }),
      })
    );

    expect(readStoredPasswordSecret()).toEqual(encrypted);
  });

  it.each([
    ["no stored wallet", null],
    ["a record that is not JSON", "{"],
    ["a default account without its secret", JSON.stringify({ defaultAccount: "{}" })],
  ])("is null for %s", (_name, record) => {
    if (record !== null) {
      localStorage.setItem(WEB_ACCOUNTS_KEY, record);
    }

    expect(readStoredPasswordSecret()).toBeNull();
  });
});
