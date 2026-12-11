import { type CommandDefinition, CommandError, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireNoModal, requireWallet } from "./guards";
import { type DesktopCommandHost } from "./host";
import { ReceiveModal } from "../components/ReceiveModal";

const output = z.object({ modal: z.literal("receive") });

/** Opens the dialog the Receive button of an account's drawer opens, for the current account. */
export const receiveCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireWallet(host);
    const { accounts } = host.getState();
    const account = accounts.items.find(item => item.address.pkh === accounts.current);
    if (account === undefined) {
      throw new CommandError("No account is selected.");
    }
    requireNoModal(host);
    await host.openModal(<ReceiveModal pkh={account.address.pkh} />, { modalId: "receive" });
    return { modal: "receive" as const };
  },
});
