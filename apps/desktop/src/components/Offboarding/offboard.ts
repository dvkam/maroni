import { logout } from "@maroni/state";
import { CustomError } from "@maroni/utils";

/** What the person is told when the main process could not clear everything. */
export const OFFBOARDING_INCOMPLETE =
  "Maroni could not remove all of its data, so some of it may remain on this computer. Please try again.";

/**
 * Off-boards the wallet. `logout` pauses the persistor and clears the page's own storage first;
 * then the main process clears the session's storage and cache and the app's files in its data
 * folder (public/localData.js), and only then does the page reload. When the main process
 * reports that anything may remain, or refuses, the page stays and the error says so.
 */
export const offboard = (persistor: { pause: () => void }) =>
  logout(persistor, [], async () => {
    const answer = await window.electronAPI.wipeLocalData().catch(() => undefined);
    if (answer?.status !== "wiped") {
      throw new CustomError(OFFBOARDING_INCOMPLETE);
    }
  });
