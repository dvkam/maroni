import { retryAccountSave } from "@maroni/components";

import { vault } from "./appVault";

export const confirmAccountSave = () =>
  retryAccountSave(() => vault.confirmAccountSave(), {
    mayRetry: () => vault.mayRetryAccountSave(),
    leaveOutcome:
      vault.getState().status === "open"
        ? "Maroni reloads and shows the lock screen. Your other accounts are still saved."
        : "Maroni reloads and goes back to the welcome screen. You will need to add this account again.",
  });
