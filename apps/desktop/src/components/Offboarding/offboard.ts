import { logout } from "@maroni/state";

/**
 * Asks the main process to clear what the page cannot: the session's storage and cache and the
 * app's files in its data folder (public/localData.js). Resolves to whether everything went; a
 * refusal counts as not. Without Electron, as when the renderer runs in a plain browser during
 * development, there is no bridge and no main process holding anything, so there is nothing to
 * clear.
 */
export const wipeMainProcessData = async (): Promise<boolean> => {
  const bridge = (window as { electronAPI?: Window["electronAPI"] }).electronAPI;
  if (bridge === undefined) {
    return true;
  }
  const answer = await bridge.wipeLocalData().catch(() => undefined);
  return answer?.status === "wiped";
};

/**
 * Off-boards the wallet and always ends in the page's reload. `logout` removes passkey unlock,
 * pauses the persistor for good and clears the page's own storage; then the main process clears
 * the rest. When it cannot clear everything, `whenIncomplete` tells the person and resolves once
 * they continue, or once a retry has cleared everything; the reload follows.
 */
export const offboard = (persistor: { pause: () => void }, whenIncomplete: () => Promise<void>) =>
  logout(persistor, [], async () => {
    if (!(await wipeMainProcessData())) {
      await whenIncomplete();
    }
  });
