import { type CommandDefinition, CommandError, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireNoModal } from "./guards";
import { type WebCommandHost } from "./host";
import { ImportWallet } from "../components/Onboarding/ImportWallet";

const output = z.object({ modal: z.literal("import-wallet") });

/** Opens the dialog of "I already have a wallet" on the welcome screen. It imports nothing. */
export const openImportCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    if (host.isOnboarded() || host.getState().accounts.current !== undefined) {
      throw new CommandError("The welcome screen is not shown.");
    }
    requireNoModal(host);
    await host.openModal(<ImportWallet />, { modalId: "import-wallet", size: "xl" });
    return { modal: "import-wallet" as const };
  },
});
