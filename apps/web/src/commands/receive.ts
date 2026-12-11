import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import {
  noInput,
  requireNoModal,
  requireUnlockedWallet,
  requireVerified,
  requireWalletDialogs,
} from "./guards";
import { type WebCommandHost } from "./host";

const output = z.object({ modal: z.literal("receive") });

/** Opens the dialog the Receive button of the account card opens. */
export const receiveCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    const account = requireUnlockedWallet(host);
    requireVerified(account);
    requireNoModal(host);
    await requireWalletDialogs(host).openReceive(account);
    return { modal: "receive" as const };
  },
});
