import {
  NONCE_NAME,
  PASSKEY_UNLOCK_KEY,
  SESSION_GENERATION_KEY,
  TAB_SESSION_KEY,
  WRAPPED_NONCE_KEY,
} from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";

import type * as LockWalletModule from "./lockWallet";
import { LOCK_REASON_KEY } from "./sessionExpiry";

type LockWallet = typeof LockWalletModule;

const { clearQueryCacheBeforeLeaving } = vi.hoisted(() => ({
  clearQueryCacheBeforeLeaving: vi.fn<() => Promise<void>>(),
}));
vi.mock("./queryCache", () => ({
  clearQueryCacheBeforeLeaving,
  clearQueryCacheOfLockedWallet: vi.fn(),
}));
// A tab whose persistor holds the current secrets.
vi.mock("./persistor", () => ({
  persistor: {
    checkStoredSecrets: vi.fn().mockResolvedValue("saved"),
    getState: () => ({ superseded: false, lostChanges: false }),
  },
}));

// The module afresh, as on a page load: a tab locks once per page.
let locking: LockWallet;

beforeEach(async () => {
  mockWindowLocation();
  clearQueryCacheBeforeLeaving.mockResolvedValue(undefined);
  localStorage.setItem("maroni:persist:v1:accounts", "{}");
  vi.resetModules();
  locking = await import("./lockWallet");
});

afterEach(() => {
  window.dispatchEvent(new Event("pagehide"));
  restoreOriginalWindowLocation();
  vi.unstubAllGlobals();
});

describe("lockWallet", () => {
  it("ends this tab's session and every other tab's, turns off passkey unlock and keeps the wallet", async () => {
    // A passkey manager that never answers: locking must not wait for it.
    const signalUnknownCredential = vi.fn(async () => new Promise<void>(() => {}));
    vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
    localStorage.setItem(WRAPPED_NONCE_KEY, "wrapped key");
    localStorage.setItem(PASSKEY_UNLOCK_KEY, JSON.stringify({ v: 1, credentialId: "AAECAw" }));
    localStorage.setItem(SESSION_GENERATION_KEY, "the session");
    sessionStorage.setItem(NONCE_NAME, "session key");
    sessionStorage.setItem(TAB_SESSION_KEY, "the session");

    await locking.lockWallet();

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    // A new session: every tab still under the old one ends.
    expect(localStorage.getItem(SESSION_GENERATION_KEY)).not.toBeNull();
    expect(localStorage.getItem(SESSION_GENERATION_KEY)).not.toBe("the session");
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBeNull();
    expect(signalUnknownCredential).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(WRAPPED_NONCE_KEY)).toBe("wrapped key");
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    // Locked on purpose: the lock screen gives no reason.
    expect(locking.readLockReason()).toBeNull();
  });

  it("locks once, however often it is asked", async () => {
    await Promise.all([locking.lockWallet(), locking.lockWallet()]);

    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe("lockChangedTab", () => {
  it("ends this tab's session, keeps passkey unlock and says why on the next lock screen only", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    sessionStorage.setItem(NONCE_NAME, "session key");

    await locking.lockChangedTab({ change: "passwordChanged", lostChanges: false });

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(locking.readLockReason()).toBe(
      "Your password was changed in another tab. Unlock with your new password."
    );
    locking.clearLockReason();
    expect(locking.readLockReason()).toBeNull();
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
    await locking.lockChangedTab(reason);

    expect(locking.readLockReason()).toBe(said);
  });

  it("gives no reason for a wallet that is gone", async () => {
    await locking.lockChangedTab(null);

    expect(locking.readLockReason()).toBeNull();
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe("readLockReason", () => {
  it.each([
    [{ ended: "idle" }, "Maroni locked after 15 minutes without use."],
    [{ ended: "lockedElsewhere" }, "Maroni was locked in another tab."],
  ])("says %o as %s", (reason, said) => {
    sessionStorage.setItem(LOCK_REASON_KEY, JSON.stringify(reason));

    expect(locking.readLockReason()).toBe(said);
  });

  it.each(['"passwordChanged"', '{"ended":"later"}', '{"change":"walletChanged"}', "{"])(
    "says nothing for a reason it does not know: %s",
    stored => {
      sessionStorage.setItem(LOCK_REASON_KEY, stored);

      expect(locking.readLockReason()).toBeNull();
    }
  );
});
