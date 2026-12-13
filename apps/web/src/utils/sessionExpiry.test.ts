import {
  LAST_USE_KEY,
  NONCE_NAME,
  PASSKEY_UNLOCK_KEY,
  PASSWORD_CHANGE_KEY,
  SESSION_GENERATION_KEY,
  TAB_SESSION_KEY,
} from "@maroni/state";
import { mockWindowLocation, restoreOriginalWindowLocation } from "@maroni/test-utils";
import { dispatchTrustedEvent } from "@maroni/test-utils/trustedEvent";
import { act, renderHook } from "@testing-library/react";

import type * as State from "@maroni/state";

import type * as SessionExpiryModule from "./sessionExpiry";

type SessionExpiry = typeof SessionExpiryModule;

// This tab's persistor, as far as the end of a session asks it: whether another tab replaced the
// secrets it holds. Shared by every load of the module below.
const opened = vi.hoisted(() => ({
  checkStoredSecrets: vi.fn<() => Promise<"saved" | "unsaved" | "superseded">>(),
  getState: vi.fn(() => ({ superseded: false, lostChanges: false })),
}));
const { clearQueryCacheBeforeLeaving, clearQueryCacheOfLockedWallet } = vi.hoisted(() => ({
  clearQueryCacheBeforeLeaving: vi.fn<() => Promise<void>>(),
  clearQueryCacheOfLockedWallet: vi.fn(),
}));

// The parts of @maroni/state that an end of a session calls and a test can make fail.
const state = vi.hoisted(() => ({
  endSessionInEveryTab: vi.fn<() => void>(),
  removePasskeyUnlock: vi.fn<() => void>(),
  startSession: vi.fn<() => void>(),
}));

vi.mock("@maroni/state", async () => {
  const actual = await vi.importActual<typeof State>("@maroni/state");
  state.endSessionInEveryTab.mockImplementation(actual.endSessionInEveryTab);
  state.removePasskeyUnlock.mockImplementation(actual.removePasskeyUnlock);
  state.startSession.mockImplementation(() => {
    actual.startSession();
  });
  return { ...actual, ...state };
});
vi.mock("./persistor", () => ({ persistor: opened }));
vi.mock("./queryCache", () => ({ clearQueryCacheBeforeLeaving, clearQueryCacheOfLockedWallet }));

const MINUTE = 60_000;
const START = Date.parse("2026-12-13T10:00:00Z");
const ACCOUNTS_KEY = "maroni:persist:v1:accounts";
// The session id Lock Maroni stores in another tab (packages/state/src/session/idleLock.ts).
const LOCKED_ELSEWHERE = "locked-0123456789abcdef0123456789abcdef";
const STORED_ACCOUNTS = JSON.stringify({ seedPhrases: '{"a":1}', secretKeys: "{}" });

// The module afresh, as on a page load: a session ends once per page.
let session: SessionExpiry;

const readReason = () => JSON.parse(sessionStorage.getItem("maroni:lock-reason") ?? "null");

/** An unlocked tab, as the password or a passkey leaves it. */
const unlockTab = () => {
  sessionStorage.setItem(NONCE_NAME, "the tab's key");
  expect(session.startTabSession()).toBe(true);
};

const button = () => document.body.querySelector("button")!;

/** Another tab changes the shared storage; this one hears of it. */
const otherTabWrites = (key: string, newValue: string | null) => {
  if (newValue === null) {
    localStorage.removeItem(key);
  } else {
    localStorage.setItem(key, newValue);
  }
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
};

const settle = async () => vi.advanceTimersByTimeAsync(0);

/** The page goes away: its idle lock stops listening, and it stops refusing input. */
const unloadPage = async () => {
  const { watchIdleLock } = await import("@maroni/state");
  watchIdleLock({ onEnd: () => {} })?.();
  window.dispatchEvent(new Event("pagehide"));
};

/** A reload: the same sessionStorage, the code loaded afresh. */
const reloadPage = async () => {
  await unloadPage();
  vi.resetModules();
  session = await import("./sessionExpiry");
};

beforeEach(async () => {
  vi.useFakeTimers({ now: START });
  mockWindowLocation();
  window.location.replace = vi.fn();
  document.body.innerHTML = '<button type="button">Send</button>';
  localStorage.setItem(ACCOUNTS_KEY, STORED_ACCOUNTS);
  clearQueryCacheBeforeLeaving.mockResolvedValue(undefined);
  opened.checkStoredSecrets.mockResolvedValue("saved");
  opened.getState.mockReturnValue({ superseded: false, lostChanges: false });
  vi.resetModules();
  session = await import("./sessionExpiry");
});

afterEach(async () => {
  await unloadPage();
  restoreOriginalWindowLocation();
  vi.useRealTimers();
});

describe("a tab's session", () => {
  it("locks after 15 minutes without use, saying so, and keeps passkey unlock", async () => {
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    unlockTab();

    await vi.advanceTimersByTimeAsync(15 * MINUTE - 1);
    expect(sessionStorage.getItem(NONCE_NAME)).toBe("the tab's key");

    await vi.advanceTimersByTimeAsync(1);
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(readReason()).toEqual({ ended: "idle" });
    expect(window.location.replace).toHaveBeenCalledWith("/");
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
  });

  it("stays open while it is used", async () => {
    unlockTab();

    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    dispatchTrustedEvent(button(), "keydown");
    await vi.advanceTimersByTimeAsync(10 * MINUTE);

    expect(sessionStorage.getItem(NONCE_NAME)).toBe("the tab's key");
    expect(localStorage.getItem(LAST_USE_KEY)).toBe(String(START + 10 * MINUTE));
  });

  it("clears the key and shows the lock screen before the cached data is deleted", async () => {
    const { promise: clearing, resolve: finishClearing } = Promise.withResolvers<void>();
    clearQueryCacheBeforeLeaving.mockReturnValueOnce(clearing);
    unlockTab();
    // What App shows the lock screen by, in place of the wallet.
    const { result } = renderHook(() => session.useIsSessionEnding());
    expect(result.current).toBe(false);

    await act(async () => vi.advanceTimersByTimeAsync(15 * MINUTE));

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(result.current).toBe(true);
    expect(window.location.replace).not.toHaveBeenCalled();

    finishClearing();
    await settle();
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("still leaves when deleting the cached data fails", async () => {
    clearQueryCacheBeforeLeaving.mockRejectedValueOnce(new Error("Clearing failed"));
    unlockTab();

    await vi.advanceTimersByTimeAsync(15 * MINUTE);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("ends with 'locked in another tab' when Maroni is locked there", async () => {
    unlockTab();

    otherTabWrites(SESSION_GENERATION_KEY, LOCKED_ELSEWHERE);
    await settle();

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(readReason()).toEqual({ ended: "lockedElsewhere" });
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("refuses the click that finds the session over, before the page sees it", async () => {
    unlockTab();
    const pageSaw = vi.fn();
    button().addEventListener("click", () => pageSaw(sessionStorage.getItem(NONCE_NAME)));

    vi.setSystemTime(START + 20 * MINUTE);
    expect(dispatchTrustedEvent(button(), "click")).toBe(false);

    expect(pageSaw).not.toHaveBeenCalled();
    // The key is gone before anything else runs; the reason is kept just before the page leaves.
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    await settle();
    expect(readReason()).toEqual({ ended: "idle" });
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("refuses all input until the page is gone", () => {
    unlockTab();
    const pageSaw = vi.fn();
    for (const type of ["pointerdown", "click", "keydown"]) {
      button().addEventListener(type, () => pageSaw(type));
    }

    vi.setSystemTime(START + 20 * MINUTE);
    dispatchTrustedEvent(button(), "pointerdown");
    // The rest of the press, and anything after it.
    dispatchTrustedEvent(button(), "click");
    button().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true }));
    expect(pageSaw).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("pagehide"));
    dispatchTrustedEvent(button(), "click");
    expect(pageSaw).toHaveBeenCalledWith("click");
  });
});

describe("one way to end, once, with the reason that matters most", () => {
  it("navigates once and keeps the first end's reason", async () => {
    unlockTab();

    const idle = session.endTabSession({ cause: "idle" });
    const lockedHere = session.endTabSession({ cause: "lockedHere" });
    await Promise.all([idle, lockedHere]);

    expect(window.location.replace).toHaveBeenCalledTimes(1);
    expect(window.location.reload).not.toHaveBeenCalled();
    expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
    expect(readReason()).toEqual({ ended: "idle" });
  });

  it("gives no reason for a wallet removed in another tab", async () => {
    unlockTab();
    localStorage.removeItem(ACCOUNTS_KEY);

    otherTabWrites(SESSION_GENERATION_KEY, null);
    await settle();

    expect(readReason()).toBeNull();
    expect(window.location.replace).toHaveBeenCalledTimes(1);
  });

  it("says that the password changed over 'locked in another tab'", async () => {
    unlockTab();
    // The password changed in another tab, and then Maroni was locked there; the check of the
    // secrets has not run yet when the lock is heard of.
    localStorage.setItem(ACCOUNTS_KEY, STORED_ACCOUNTS);
    localStorage.setItem(PASSWORD_CHANGE_KEY, STORED_ACCOUNTS);
    opened.checkStoredSecrets.mockResolvedValue("superseded");
    opened.getState.mockReturnValue({ superseded: false, lostChanges: true });

    otherTabWrites(SESSION_GENERATION_KEY, LOCKED_ELSEWHERE);
    await settle();

    expect(readReason()).toEqual({ change: "passwordChanged", lostChanges: true });
  });

  it("says that the wallet changed over the idle lock", async () => {
    unlockTab();
    opened.getState.mockReturnValue({ superseded: true, lostChanges: false });
    opened.checkStoredSecrets.mockResolvedValue("superseded");

    await vi.advanceTimersByTimeAsync(15 * MINUTE);

    expect(readReason()).toEqual({ change: "walletChanged", lostChanges: false });
  });

  it("says 'locked in another tab' over the idle lock", async () => {
    unlockTab();
    await vi.advanceTimersByTimeAsync(10 * MINUTE);

    // Locked elsewhere while this tab's time was not up.
    otherTabWrites(SESSION_GENERATION_KEY, LOCKED_ELSEWHERE);
    await vi.advanceTimersByTimeAsync(10 * MINUTE);

    expect(readReason()).toEqual({ ended: "lockedElsewhere" });
    expect(window.location.replace).toHaveBeenCalledTimes(1);
  });

  it("does not wait for a check of the secrets that never answers", async () => {
    unlockTab();
    opened.checkStoredSecrets.mockReturnValue(new Promise(() => {}));

    await vi.advanceTimersByTimeAsync(15 * MINUTE);
    expect(window.location.replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);

    expect(window.location.replace).toHaveBeenCalledWith("/");
    expect(readReason()).toEqual({ ended: "idle" });
  });

  it.each([
    ["Lock Maroni here fails to end the other tabs' session", state.endSessionInEveryTab],
    ["turning passkey unlock off fails", state.removePasskeyUnlock],
  ])("still locks this tab when %s", async (_, failing) => {
    unlockTab();
    const { result } = renderHook(() => session.useIsSessionEnding());
    failing.mockImplementationOnce(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });

    const locking = session.endTabSession({ cause: "lockedHere" });

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    await act(async () => locking);
    expect(result.current).toBe(true);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it("still leaves when the reason cannot be kept", async () => {
    unlockTab();
    vi.mocked(sessionStorage.setItem).mockImplementationOnce(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });

    await vi.advanceTimersByTimeAsync(15 * MINUTE);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });
});

describe("signing out", () => {
  it("removes the wallet, after taking it off the screen with the key gone", async () => {
    unlockTab();
    const { result } = renderHook(() => session.useIsSessionEnding());
    const keyAtLogout: unknown[] = [];
    const logout = vi.fn(async () => {
      keyAtLogout.push(sessionStorage.getItem(NONCE_NAME));
      await Promise.resolve();
    });

    await act(async () => session.signOutOfTab(logout));

    expect(keyAtLogout).toEqual([null]);
    expect(result.current).toBe(true);
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("leaves for the lock screen when removing the wallet fails", async () => {
    unlockTab();
    const logout = vi.fn(async () => Promise.reject(new Error("Quota exceeded")));

    await session.signOutOfTab(logout);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("leaves for the lock screen when removing the wallet never finishes", async () => {
    unlockTab();
    const pageSaw = vi.fn();
    button().addEventListener("click", pageSaw);

    const signingOut = session.signOutOfTab(async () => new Promise<void>(() => {}));
    // Meanwhile nothing of the wallet can be used.
    dispatchTrustedEvent(button(), "click");
    await vi.advanceTimersByTimeAsync(10_000 - 1);
    expect(window.location.replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await signingOut;

    expect(pageSaw).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(window.location.replace).toHaveBeenCalledTimes(1);
  });

  it("is the one end of the session: the idle lock and a second sign-out change nothing", async () => {
    unlockTab();
    const logout = vi.fn(async () => new Promise<void>(() => {}));

    const signingOut = session.signOutOfTab(logout);
    void session.signOutOfTab(logout);
    await vi.advanceTimersByTimeAsync(15 * MINUTE);
    await signingOut;

    expect(logout).toHaveBeenCalledTimes(1);
    expect(clearQueryCacheBeforeLeaving).not.toHaveBeenCalled();
    expect(window.location.replace).toHaveBeenCalledTimes(1);
  });

  it("does not run while the session ends for the lock screen", async () => {
    unlockTab();
    const ending = session.endTabSession({ cause: "idle" });
    const logout = vi.fn(async () => {});

    await session.signOutOfTab(logout);
    await ending;

    expect(logout).not.toHaveBeenCalled();
  });
});

describe("unlocking", () => {
  it("joins the session another tab stored at the same moment", () => {
    // The other tab's id is stored right after this tab's own.
    state.startSession.mockImplementationOnce(() => {
      localStorage.setItem(SESSION_GENERATION_KEY, "mine");
      sessionStorage.setItem(TAB_SESSION_KEY, "mine");
      localStorage.setItem(LAST_USE_KEY, String(START));
      localStorage.setItem(SESSION_GENERATION_KEY, "the other tab's");
    });

    unlockTab();

    expect(state.startSession).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(TAB_SESSION_KEY)).toBe("the other tab's");
  });
});

describe("a reload", () => {
  it("goes on with the session the tab was unlocked under", async () => {
    unlockTab();
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    await reloadPage();

    expect(session.resumeTabSession()).toBe(true);
    expect(clearQueryCacheOfLockedWallet).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5 * MINUTE);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(window.location.replace).toHaveBeenCalledWith("/");
  });

  it("starts at the lock screen without a reason when the session is over", async () => {
    unlockTab();
    vi.setSystemTime(START + 15 * MINUTE);
    localStorage.setItem(PASSKEY_UNLOCK_KEY, "sealed key");
    await reloadPage();

    expect(session.resumeTabSession()).toBe(false);

    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(sessionStorage.getItem(TAB_SESSION_KEY)).toBeNull();
    expect(readReason()).toBeNull();
    expect(clearQueryCacheOfLockedWallet).toHaveBeenCalledTimes(1);
    expect(window.location.replace).not.toHaveBeenCalled();
    expect(localStorage.getItem(PASSKEY_UNLOCK_KEY)).toBe("sealed key");
  });

  it("locks a tab unlocked before this version, which has no shared session", () => {
    sessionStorage.setItem(NONCE_NAME, "the tab's key");
    sessionStorage.setItem("sessionExpiresAt", String(START + 20 * MINUTE));

    expect(session.resumeTabSession()).toBe(false);
    expect(sessionStorage.getItem(NONCE_NAME)).toBeNull();
    expect(sessionStorage.getItem("sessionExpiresAt")).toBeNull();
  });
});

describe("restoring a wallet backup", () => {
  it("starts a fresh session before the reload", () => {
    localStorage.setItem(SESSION_GENERATION_KEY, "an old session");
    localStorage.setItem(LAST_USE_KEY, String(START - 60 * MINUTE));

    session.reloadWithSession("restored-nonce");

    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(NONCE_NAME)).toBe("restored-nonce");
    expect(localStorage.getItem(SESSION_GENERATION_KEY)).not.toBe("an old session");
    expect(sessionStorage.getItem(TAB_SESSION_KEY)).toBe(
      localStorage.getItem(SESSION_GENERATION_KEY)
    );
    expect(localStorage.getItem(LAST_USE_KEY)).toBe(String(START));
    expect(session.resumeTabSession()).toBe(true);
  });

  it("keeps this tab's key and session if the reload fails", () => {
    sessionStorage.setItem(NONCE_NAME, "test-nonce");
    sessionStorage.setItem(TAB_SESSION_KEY, "this tab's session");
    vi.mocked(window.location.reload).mockImplementation(() => {
      throw new Error("Reload failed");
    });

    expect(() => session.reloadWithSession("restored-nonce")).toThrow("Reload failed");

    expect(sessionStorage.getItem(NONCE_NAME)).toBe("test-nonce");
    expect(sessionStorage.getItem(TAB_SESSION_KEY)).toBe("this tab's session");
  });
});
