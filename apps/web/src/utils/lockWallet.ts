import { clearQueryCacheBeforeLeaving } from "./queryCache";

/**
 * Locks this tab. Its session key is in sessionStorage and the data it fetched is cached in
 * IndexedDB; both are removed, and the reload that follows starts at the lock screen. The Security
 * menu describes this (./securityFacts.ts).
 */
export const lockWallet = async (): Promise<void> => {
  sessionStorage.clear();
  await clearQueryCacheBeforeLeaving().catch(() => {});
  window.location.reload();
};
