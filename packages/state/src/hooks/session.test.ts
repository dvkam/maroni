import { DECRYPTION_ERROR, PASSWORD_ATTEMPTS_STORAGE_KEY } from "@maroni/crypto";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import { clearSessionKey, clearStorage } from "./session";
import { PASSKEY_UNLOCK_KEY } from "../utils/passkeyUnlockStorage";
import { withPasswordAttempt } from "../utils/passwordAttempts";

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
  it("turns off passkey unlock along with the wallet", () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");

    clearStorage();

    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
  });
});

describe("clearSessionKey", () => {
  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  it("turns off passkey unlock along with the key it opens", () => {
    mockWindowLocation();
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    localStorage.setItem("maroni:nonce:v1", "wrapped key");

    clearSessionKey();

    expect(localStorage.getItem("maroni:nonce:v1")).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});
