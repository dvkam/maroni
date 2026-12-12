import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireNoModal, requireUnlockedWallet, requireWalletDialogs } from "./guards";
import { type WebCommandHost } from "./host";
import { BATCH_CART_DRAWER_ID } from "../components/BatchCart/drawerId";

const output = z.object({ modal: z.literal(BATCH_CART_DRAWER_ID) });

const requireCartOffered = (host: WebCommandHost) => {
  requireUnlockedWallet(host);
  requireNoModal(host);
  return requireWalletDialogs(host);
};

/**
 * Opens the batch cart of the selected network in the drawer, as the batch button of the header
 * does, whether or not it holds operations. It adds, changes and signs nothing.
 */
export const batchCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    const open = await requireCartOffered(host).loadBatchCart();
    // The wallet may have locked, or another dialog opened, while the cart was loading.
    requireCartOffered(host);
    await open();
    return { modal: BATCH_CART_DRAWER_ID };
  },
});
