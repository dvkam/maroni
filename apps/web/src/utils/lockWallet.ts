import { removePasskeyUnlock } from "@maroni/state";

import { clearQueryCacheBeforeLeaving } from "./queryCache";

/**
 * Locks this tab. Its session key is in sessionStorage and the data it fetched is cached in
 * IndexedDB; both are removed, and the reload that follows starts at the lock screen. The Security
 * menu describes this (./securityFacts.ts).
 *
 * Locking on purpose means "ask for my password next time", so it also turns off passkey unlock
 * in this browser and tells the passkey manager, without waiting for it. A tab that closes or
 * runs out of time locks without it and keeps it.
 */
export const lockWallet = async (): Promise<void> => {
  removePasskeyUnlock();
  sessionStorage.clear();
  await clearQueryCacheBeforeLeaving().catch(() => {});
  window.location.reload();
};
