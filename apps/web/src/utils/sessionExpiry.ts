import { NONCE_NAME } from "@maroni/state";

import { clearQueryCacheBeforeLeaving, clearQueryCacheOfLockedWallet } from "./queryCache";

/**
 * How long a tab stays unlocked, counted from the unlock; using the app does not extend it. The
 * Security menu states this duration and what ends a session, so it reads it from here.
 */
export const SESSION_DURATION = 30 * 60 * 1000;
const SESSION_EXPIRY = "sessionExpiresAt";
let timeout: number | undefined;

const remainingTime = () => {
  const expiresAt = Number(sessionStorage.getItem(SESSION_EXPIRY));
  return Number.isFinite(expiresAt) ? expiresAt - Date.now() : 0;
};

const clearTimer = () => {
  window.clearTimeout(timeout);
  window.removeEventListener("pageshow", checkExpiry);
  document.removeEventListener("visibilitychange", checkExpiry);
};

const clearSession = () => {
  clearTimer();
  sessionStorage.removeItem(SESSION_EXPIRY);
  sessionStorage.removeItem(NONCE_NAME);
};

const expireSession = async () => {
  clearSession();
  await clearQueryCacheBeforeLeaving().catch(() => {});
  window.location.replace("/");
};

const checkExpiry = () => {
  if (!sessionStorage.getItem(NONCE_NAME)) {
    clearSession();
    clearQueryCacheOfLockedWallet();
  } else if (remainingTime() <= 0) {
    void expireSession();
  } else {
    scheduleExpiry();
  }
};

const scheduleExpiry = () => {
  window.clearTimeout(timeout);
  timeout = window.setTimeout(checkExpiry, remainingTime());
  window.addEventListener("pageshow", checkExpiry);
  document.addEventListener("visibilitychange", checkExpiry);
};

const recordSessionExpiry = () => {
  sessionStorage.setItem(SESSION_EXPIRY, String(Date.now() + SESSION_DURATION));
};

export const startSessionExpiry = () => {
  recordSessionExpiry();
  scheduleExpiry();
};

export const reloadWithSession = (nonce: string) => {
  const previous = [NONCE_NAME, SESSION_EXPIRY].map(
    key => [key, sessionStorage.getItem(key)] as const
  );
  try {
    sessionStorage.setItem(NONCE_NAME, nonce);
    recordSessionExpiry();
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

export const restoreSessionExpiry = () => {
  if (remainingTime() <= 0) {
    clearSession();
    clearQueryCacheOfLockedWallet();
    return false;
  }
  scheduleExpiry();
  return true;
};
