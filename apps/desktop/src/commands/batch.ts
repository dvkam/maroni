import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireNoModal, requireWallet } from "./guards";
import { type DesktopCommandHost } from "./host";

const output = z.object({ screen: z.literal("batch") });

/**
 * Shows the Batch screen, as Batch in the side menu does, whether or not it holds operations. It
 * adds, changes and signs nothing. The screen does not change behind an open dialog, which may be
 * a request waiting for the person.
 */
export const batchCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireWallet(host);
    requireNoModal(host);
    await host.navigate("/batch");
    return { screen: "batch" as const };
  },
});
