import { ASSET_SEARCH_MODAL_ID, ASSET_SEARCH_MODAL_OPTIONS } from "@maroni/components";
import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { requireNoModal, requireWallet } from "./guards";
import { type DesktopCommandHost } from "./host";

// Room for any symbol, name, contract address or collection the search matches.
const input = z
  .object({ query: z.string().max(100).optional() })
  .strict()
  .optional();

const output = z.object({ modal: z.literal(ASSET_SEARCH_MODAL_ID) });

const requireSearchable = (host: DesktopCommandHost) => {
  requireWallet(host);
  requireNoModal(host);
};

/**
 * Opens the asset search as its button and its shortcut do, over every account's assets, with the
 * query typed into its field. It chooses no result: the person does.
 */
export const searchCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<z.infer<typeof input>, z.infer<typeof output>> => ({
  ...meta,
  input,
  output,
  handler: async values => {
    requireSearchable(host);
    const { AssetSearchDialog } = await import("../components/AssetSearch/AssetSearchDialog");
    // Another dialog may have opened while the dialog was loading.
    requireSearchable(host);
    await host.openModal(
      <AssetSearchDialog initialQuery={values?.query ?? ""} />,
      ASSET_SEARCH_MODAL_OPTIONS
    );
    return { modal: ASSET_SEARCH_MODAL_ID };
  },
});
