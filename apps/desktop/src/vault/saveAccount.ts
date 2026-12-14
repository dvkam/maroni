import { retryAccountSave } from "@maroni/components";

import { vault } from "./appVault";

export const confirmAccountSave = () =>
  retryAccountSave(
    () => vault.confirmAccountSave(),
    () => !vault.isPaused() && !vault.isLocking()
  );
