import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireUnlockedWallet } from "./guards";
import { type WebCommandHost } from "./host";
import { type WebTabRoute } from "../routePreloaders";

const TAB_SCREENS = {
  "/tokens": "tokens",
  "/nfts": "nfts",
  "/earn": "earn",
  "/activity": "activity",
} as const satisfies Record<WebTabRoute, string>;

const output = z.object({ screen: z.enum(["tokens", "nfts", "earn", "activity"]) });

/** A command that shows one of the tabs of the unlocked wallet, as its tab in the navbar does. */
export const navigationCommand = (
  meta: CommandMeta,
  host: WebCommandHost,
  to: WebTabRoute
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireUnlockedWallet(host);
    await host.navigate(to);
    return { screen: TAB_SCREENS[to] };
  },
});
