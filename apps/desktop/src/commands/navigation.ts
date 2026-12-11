import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { z } from "zod";

import { noInput, requireWallet } from "./guards";
import { type DesktopCommandHost, type DesktopNavRoute } from "./host";

const SCREENS = {
  "/home": "home",
  "/tokens": "tokens",
  "/nfts": "nfts",
  "/operations": "activity",
} as const satisfies Record<DesktopNavRoute, string>;

const output = z.object({ screen: z.enum(["home", "tokens", "nfts", "activity"]) });

/** A command that shows one of the screens of the side menu. */
export const navigationCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost,
  to: DesktopNavRoute
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: async () => {
    requireWallet(host);
    await host.navigate(to);
    return { screen: SCREENS[to] };
  },
});
