import { withTimeout } from "@maroni/core";
import {
  NONCE_NAME,
  PASSWORD_CHANGE_KEY,
  type SessionEnd,
  type StorePersistor,
  TAB_SESSION_KEY,
  describeSecretsChange,
  endSessionInEveryTab,
  readStoredAccountsRecord,
  removePasskeyUnlock,
  startSession,
  watchIdleLock,
} from "@maroni/state";
import { useSyncExternalStore } from "react";

import { persistor } from "./persistor";
import { clearQueryCacheBeforeLeaving, clearQueryCacheOfLockedWallet } from "./queryCache";

/**
 * The session of a web tab: how it starts, and the one way it ends.
 *
 * When the wallet counts as idle is decided in @maroni/state (session/idleLock.ts): after 15
 * minutes without use in any tab, or at once when Maroni is locked in another tab. The Security
 * menu states this (./securityFacts.ts).
 *
 * Every end of a session goes through `endTabSession` (or `signOutOfTab`), once: the
 * idle lock, Lock Maroni in this tab, a change of the wallet in another tab, its removal there,
 * and signing out here. The first call stops every watcher, clears this tab's key from
 * sessionStorage before anything is awaited, and wins; later calls change nothing. The lock screen
 * says why, by a fixed precedence: a wallet that was removed gives no reason; one whose password
 * or secrets were changed in another tab says so; then "locked in another tab"; then the idle
 * lock.
 */

/** Where a tab that locked keeps the reason, for its lock screen after the reload. */
export const LOCK_REASON_KEY = "maroni:lock-reason";

/** What another tab changed, when it replaced the seed phrases and keys this tab holds. */
export type ChangeReason = {
  // "passwordChanged" only where the tab could establish it (describeSecretsChange in
  // @maroni/state).
  readonly change: "passwordChanged" | "walletChanged";
  /** This tab had changes that were not written yet; they never are. */
  readonly lostChanges: boolean;
};

/** Why this tab locked, as its lock screen reads it. */
export type LockReason = ChangeReason | { readonly ended: SessionEnd };

/** What ends this tab's session. */
export type TabSessionEnd =
  | { readonly cause: SessionEnd }
  | { readonly cause: "lockedHere" }
  | { readonly cause: "secretsChanged"; readonly reason: ChangeReason }
  | { readonly cause: "walletRemoved" };

// A hidden tab's check of the stored secrets waits for its writes; locking does not wait longer.
const SECRETS_CHECK_TIMEOUT = 3000;

// Whether this tab's session is ending; it ends once.
let isEnding = false;
let stopIdleLock: (() => void) | null = null;
const stops = new Set<() => void>();
const endingListeners = new Set<() => void>();

/** Stops `stop`, a watcher of this tab's wallet, when the session ends. */
export const stopWithSession = (stop: () => void): void => {
  stops.add(stop);
};

const stopWatching = () => {
  stopIdleLock?.();
  stopIdleLock = null;
  for (const stop of stops) {
    stop();
  }
  stops.clear();
};

const subscribe = (listener: () => void) => {
  endingListeners.add(listener);
  return () => {
    endingListeners.delete(listener);
  };
};

/**
 * Whether this tab's session has ended and the page is on its way to the lock screen; the wallet
 * is not shown meanwhile.
 */
export const useIsSessionEnding = (): boolean => useSyncExternalStore(subscribe, () => isEnding);

const writeReason = (reason: LockReason | null) => {
  if (reason === null) {
    sessionStorage.removeItem(LOCK_REASON_KEY);
  } else {
    sessionStorage.setItem(LOCK_REASON_KEY, JSON.stringify(reason));
  }
};

/** Why the lock screen says this tab locked: `superseded` holds the lost changes, if it was. */
const reasonFor = (end: TabSessionEnd, superseded: boolean | null): LockReason | null => {
  if (end.cause === "walletRemoved" || end.cause === "lockedHere") {
    return null;
  }
  const stored = readStoredAccountsRecord();
  if (stored === null) {
    return null;
  }
  if (end.cause === "secretsChanged") {
    return end.reason;
  }
  if (superseded !== null) {
    return {
      change: describeSecretsChange(stored, localStorage.getItem(PASSWORD_CHANGE_KEY)),
      lostChanges: superseded,
    };
  }
  return { ended: end.cause };
};

// Whether another tab replaced the secrets this tab holds, also where the event of it has not
// been handled yet.
const checkSuperseded = async (opened: StorePersistor | null): Promise<boolean | null> => {
  if (opened === null) {
    return null;
  }
  try {
    const state = await withTimeout(async () => opened.checkStoredSecrets(), SECRETS_CHECK_TIMEOUT);
    return state === "superseded" ? opened.getState().lostChanges : null;
  } catch {
    return null;
  }
};

// Until the page is gone, input reaches nothing: neither the click that ended the session nor
// what follows it acts on anything the page still holds, whether a person or `window.maroniApi`
// sent it. Each event is named so that the catalog of listeners outside JSX can see it
// (packages/components/src/utils/maroniUiCoverage.test.ts).
const refuseInput = () => {
  const refuse = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("pointerdown", refuse, true);
  window.addEventListener("mousedown", refuse, true);
  window.addEventListener("click", refuse, true);
  window.addEventListener("keydown", refuse, true);
  window.addEventListener("input", refuse, true);
  window.addEventListener("submit", refuse, true);
  window.addEventListener(
    "pagehide",
    () => {
      window.removeEventListener("pointerdown", refuse, true);
      window.removeEventListener("mousedown", refuse, true);
      window.removeEventListener("click", refuse, true);
      window.removeEventListener("keydown", refuse, true);
      window.removeEventListener("input", refuse, true);
      window.removeEventListener("submit", refuse, true);
    },
    { once: true }
  );
};

// Runs `step`; a step that throws does not keep the session from ending.
const attempt = (step: () => void) => {
  try {
    step();
  } catch {
    // The page still leaves for the lock screen, which is what matters.
  }
};

// The part every end does first and synchronously, so that nothing after it can leave the wallet
// open: no watcher, no key, no wallet on screen, no input. False when the session already ends.
const beginEnding = (): boolean => {
  if (isEnding) {
    return false;
  }
  isEnding = true;
  attempt(stopWatching);
  attempt(() => {
    sessionStorage.clear();
  });
  attempt(refuseInput);
  for (const listener of endingListeners) {
    attempt(listener);
  }
  return true;
};

/**
 * Ends this tab's session, once. Synchronously: stops every watcher, clears the tab's key and the
 * rest of its sessionStorage, takes the wallet off the screen and refuses input. Then it deletes
 * the cached data (at most 3 seconds), keeps the reason for the lock screen, and leaves for it: a
 * session that ended by itself at `/`, one locked here or changed elsewhere with a reload, as
 * before. Passkey unlock stays, except for Lock Maroni here, which turns it off and ends the
 * session in every tab. A step that fails changes none of this: the page always leaves.
 */
export const endTabSession = async (end: TabSessionEnd): Promise<void> => {
  if (!beginEnding()) {
    return;
  }
  try {
    if (end.cause === "lockedHere") {
      attempt(endSessionInEveryTab);
      attempt(removePasskeyUnlock);
    }
    const checking =
      end.cause === "idle" || end.cause === "lockedElsewhere"
        ? checkSuperseded(persistor)
        : Promise.resolve(null);
    const [, superseded] = await Promise.all([
      clearQueryCacheBeforeLeaving().catch(() => {}),
      checking,
    ]);
    attempt(() => {
      writeReason(reasonFor(end, superseded));
    });
  } finally {
    if (end.cause === "idle" || end.cause === "lockedElsewhere") {
      window.location.replace("/");
    } else {
      window.location.reload();
    }
  }
};

// Longer than any sign-out takes; one that hangs, for example on a dApp connection, ends anyway.
const SIGN_OUT_TIMEOUT = 10_000;

/**
 * Signs out: ends this tab's session as `endTabSession` does, then runs `logout`, which removes the
 * wallet from this browser. A sign-out that fails or takes longer than 10 seconds still leaves for
 * `/`, where the wallet, if it is still stored, asks for the password again.
 */
export const signOutOfTab = async (logout: () => Promise<void>): Promise<void> => {
  if (!beginEnding()) {
    return;
  }
  try {
    await withTimeout(logout, SIGN_OUT_TIMEOUT);
  } catch {
    // Leaving below is what matters.
  } finally {
    window.location.replace("/");
  }
};

const watchTabSession = (): boolean => {
  stopIdleLock = watchIdleLock({
    onEnd: why => {
      void endTabSession({ cause: why });
    },
  });
  return stopIdleLock !== null;
};

/**
 * Starts the session of a tab that has just been unlocked and holds its key: unlocking counts as
 * use in every tab. False when the browser would not store it; the tab must not open then.
 */
export const startTabSession = (): boolean => {
  startSession();
  sessionStorage.removeItem(LOCK_REASON_KEY);
  if (watchTabSession()) {
    return true;
  }
  // Another tab started a session at the same moment and its id was stored last: join it.
  startSession();
  return watchTabSession();
};

/**
 * Goes on with the session of a tab that was reloaded or restored. False, with its key and the
 * cached data removed, when the session is over; the tab starts at the lock screen then.
 */
export const resumeTabSession = (): boolean => {
  if (watchTabSession()) {
    return true;
  }
  sessionStorage.removeItem(NONCE_NAME);
  sessionStorage.removeItem(TAB_SESSION_KEY);
  // Where a tab unlocked before the idle lock kept its deadline.
  sessionStorage.removeItem("sessionExpiresAt");
  clearQueryCacheOfLockedWallet();
  return false;
};

/** A restored backup: reloads with its key and a session of its own. */
export const reloadWithSession = (nonce: string) => {
  const previous = [NONCE_NAME, TAB_SESSION_KEY].map(
    key => [key, sessionStorage.getItem(key)] as const
  );
  try {
    sessionStorage.setItem(NONCE_NAME, nonce);
    startSession();
    window.location.reload();
  } catch (error) {
    for (const [key, value] of previous) {
      if (value === null) {
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
      }
    }
    throw error;
  }
};
