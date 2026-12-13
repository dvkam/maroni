import { type CommandDefinition, CommandError, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput } from "./guards";
import { type DesktopCommandHost } from "./host";

const output = z.object({ locked: z.literal(true) });

/**
 * Locks the wallet as "Lock Maroni" in the side menu does, with the same name and meaning as the
 * web app's command. Locking reloads the page, so it starts after this command has answered.
 */
export const lockCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: () => {
    if (host.isLocked()) {
      throw new CommandError("The wallet is locked.");
    }
    if (host.getState().accounts.items.length === 0) {
      throw new CommandError("No wallet is set up yet.");
    }
    // A new wallet whose first account is still being saved has nothing to lock yet.
    if (!host.isOpen()) {
      throw new CommandError("The wallet is not open yet.");
    }
    setTimeout(() => void host.lock(), 0);
    return { locked: true as const };
  },
});
