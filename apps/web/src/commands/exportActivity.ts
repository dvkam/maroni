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

const output = z.object({ modal: z.literal("export-activity") });

// The Activity screen offers the export for a verified account, on a network that shows more
// than balances.
const requireExportOffered = (host: WebCommandHost) => {
  const account = requireUnlockedWallet(host);
  requireVerified(account);
  requireNoModal(host);
  return { account, dialogs: requireWalletDialogs(host) };
};

/**
 * Opens the export dialog the Export button of the Activity screen opens, for the current
 * account. It exports nothing: the person chooses the accounts, time frame and format, and starts
 * the export.
 */
export const exportActivityCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    const open = await requireExportOffered(host).dialogs.loadActivityExport();
    // The wallet may have locked, the account changed or another dialog opened meanwhile.
    await open(requireExportOffered(host).account);
    return { modal: "export-activity" as const };
  },
});
