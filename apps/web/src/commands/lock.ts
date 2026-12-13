import { type CommandDefinition, CommandError, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput } from "./guards";
import { type WebCommandHost } from "./host";

const output = z.object({ locked: z.literal(true) });

/**
 * Locks every tab as "Lock Maroni" in the menu does, and on the same condition: the menu offers
 * it once an account is verified. Locking reloads the page, so it starts after this command has
 * answered.
 */
export const lockCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: () => {
    const { accounts } = host.getState();
    if (accounts.current === undefined) {
      throw new CommandError("The wallet is locked.");
    }
    if (!accounts.items.some(account => account.type !== "mnemonic" || account.isVerified)) {
      throw new CommandError("The wallet can be locked once an account is verified.");
    }
    setTimeout(() => void host.lock(), 0);
    return { locked: true as const };
  },
});
