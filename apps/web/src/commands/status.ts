import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { z } from "zod";

import { noInput } from "./guards";
import { type WebCommandHost } from "./host";

const SCREENS = [
  "welcome",
  "lock",
  "tokens",
  "nfts",
  "earn",
  "activity",
  "etherlink",
  "other",
] as const;

type Screen = (typeof SCREENS)[number];

const output = z.object({
  screen: z.enum(SCREENS),
  isLocked: z.boolean(),
  network: z.string(),
  accountCount: z.number().int().nonnegative(),
});

const TAB_SCREENS: Readonly<Record<string, Screen>> = {
  "/tokens": "tokens",
  "/nfts": "nfts",
  "/earn": "earn",
  "/activity": "activity",
};

// The same choice the app makes between its screens (components/App/App.tsx and
// AuthenticatedApp.tsx), then the tab the router shows.
const currentScreen = (host: WebCommandHost): Screen => {
  const { accounts, networks } = host.getState();
  if (accounts.current === undefined) {
    return host.isOnboarded() ? "lock" : "welcome";
  }
  if (isEtherlinkMichelson(networks.current)) {
    return "etherlink";
  }
  return TAB_SCREENS[host.getPath()] ?? "other";
};

/**
 * Reports where the app is. Nothing in it identifies the person: no address, balance or label.
 * The wallet counts as locked whenever this tab has none open, also before one is imported.
 */
export const statusCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: () => {
    const { accounts, networks } = host.getState();
    return {
      screen: currentScreen(host),
      isLocked: accounts.current === undefined,
      network: networks.current.name,
      accountCount: accounts.items.length,
    };
  },
});
