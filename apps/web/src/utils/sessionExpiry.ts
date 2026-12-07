import { NONCE_NAME } from "@maroni/state";

const SESSION_DURATION = 30 * 60 * 1000;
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

const checkExpiry = () => {
  if (!sessionStorage.getItem(NONCE_NAME)) {
    clearSession();
  } else if (remainingTime() <= 0) {
    clearSession();
    window.location.replace("/");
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

export const startSessionExpiry = () => {
  sessionStorage.setItem(SESSION_EXPIRY, String(Date.now() + SESSION_DURATION));
  scheduleExpiry();
};

export const restoreSessionExpiry = () => {
  if (remainingTime() <= 0) {
    clearSession();
    return false;
  }
  scheduleExpiry();
  return true;
};
