import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { requireNoModal, requireUnlockedWallet, requireWalletDialogs } from "./guards";
import { type WebCommandHost } from "./host";

// Room for any symbol, name, contract address or collection the search matches.
const input = z
  .object({ query: z.string().max(100).optional() })
  .strict()
  .optional();

// ASSET_SEARCH_MODAL_ID, written out so that this module imports nothing of the search.
const output = z.object({ modal: z.literal("asset-search") });

// The search opens over the signed-in wallet, wherever it shows, as its shortcut does.
const requireSearchable = (host: WebCommandHost) => {
  requireUnlockedWallet(host);
  requireNoModal(host);
  return requireWalletDialogs(host);
};

/**
 * Opens the asset search as its button and its shortcut do, with the query typed into its field.
 * It chooses no result: the person does, and only then does a token open its send form or an NFT
 * its drawer.
 */
export const searchCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<z.infer<typeof input>, z.infer<typeof output>> => ({
  ...meta,
  input,
  output,
  handler: async values => {
    const open = await requireSearchable(host).loadAssetSearch();
    // The wallet may have locked, or another dialog opened, while the search was loading.
    requireSearchable(host);
    await open(values?.query ?? "");
    return { modal: "asset-search" as const };
  },
});
