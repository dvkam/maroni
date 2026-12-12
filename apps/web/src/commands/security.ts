import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireNoModal, requireUnlockedWallet, requireWalletDialogs } from "./guards";
import { type WebCommandHost } from "./host";

const output = z.object({ modal: z.literal("security") });

/**
 * Opens the Security page that Security in the menu opens. It turns nothing on or off: its
 * buttons are for the person.
 */
export const securityCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireUnlockedWallet(host);
    requireNoModal(host);
    await requireWalletDialogs(host).openSecurity();
    return { modal: "security" as const };
  },
});
