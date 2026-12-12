import { NONCE_NAME, PASSKEY_UNLOCK_KEY, WRAPPED_NONCE_KEY } from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import {
  LOCK_REASON_KEY,
  clearLockReason,
  lockChangedTab,
  lockWallet,
  readLockReason,
} from "./lockWallet";
import { clearQueryCacheBeforeLeaving } from "./queryCache";

vi.mock("./queryCache", () => ({
  clearQueryCacheBeforeLeaving: vi.fn().mockResolvedValue(undefined),
}));

describe("lockWallet", () => {
  beforeEach(() => {
    mockWindowLocation();
  });

  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ends this tab's session, turns off passkey unlock and keeps the wallet", async () => {
    // A passkey manager that never answers: locking must not wait for it.
    const signalUnknownCredential = vi.fn(async () => new Promise<void>(() => {}));
    vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
    localStorage.setItem(WRAPPED_NONCE_KEY, "wrapped key");
    localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));
    sessionStorage.setItem(NONCE_NAME, "session key");

    await lockWallet();

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("wrapped key");
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe("lockChangedTab", () => {
  beforeEach(() => {
    mockWindowLocation();
  });

  afterEach(() => {
    restoreOriginalWindowLocation();
  });

  it("ends this tab's session, keeps passkey unlock and says why on the next lock screen only", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    sessionStorage.setItem(NONCE_NAME, "session key");

    await lockChangedTab({ change: "passwordChanged", lostChanges: false });

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(readLockReason()).toBe(
      "Your password was changed in another tab. Unlock with your new password."
    );
    clearLockReason();
    expect(readLockReason()).toBeNull();
  });

  it.each([
    [
      { change: "walletChanged", lostChanges: false },
      "Your wallet was changed in another tab. Unlock to continue.",
    ],
    [
      { change: "walletChanged", lostChanges: true },
      "Your wallet was changed in another tab. Unlock to continue. Changes you made in this tab just before may not have been saved.",
    ],
    [
      { change: "passwordChanged", lostChanges: true },
      "Your password was changed in another tab. Unlock with your new password. Changes you made in this tab just before may not have been saved.",
    ],
  ] as const)("says %o as %s", async (reason, said) => {
    await lockChangedTab(reason);

    expect(readLockReason()).toBe(said);
  });

  it("says nothing for a reason it does not know", () => {
    sessionStorage.setItem(LOCK_REASON_KEY, "passwordChanged");
    expect(readLockReason()).toBeNull();
  });

  it("gives no reason for a wallet that is gone", async () => {
    await lockChangedTab(null);

    expect(readLockReason()).toBeNull();
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});
