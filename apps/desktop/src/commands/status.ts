import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { z } from "zod";

import { noInput } from "./guards";
import { type DesktopCommandHost } from "./host";

const SCREENS = [
  "welcome",
  "home",
  "tokens",
  "nfts",
  "activity",
  "address-book",
  "settings",
  "help",
  "batch",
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

const PATH_SCREENS: Readonly<Record<string, Screen>> = {
  "/home": "home",
  "/tokens": "tokens",
  "/nfts": "nfts",
  "/operations": "activity",
  "/address-book": "address-book",
  "/settings": "settings",
  "/help": "help",
  "/batch": "batch",
};

// The same choice the router makes (routerConfig.tsx): the welcome screen until a wallet is set
// up, the read-only accounts view on Etherlink Michelson, otherwise the screen of the path.
const currentScreen = (host: DesktopCommandHost): Screen => {
  const { accounts, networks } = host.getState();
  if (accounts.items.length === 0) {
    return "welcome";
  }
  if (isEtherlinkMichelson(networks.current)) {
    return "etherlink";
  }
  const path = host.getPath();
  // An NFT opened on the accounts screen has a path of its own below /home.
  return PATH_SCREENS[path] ?? (path.startsWith("/home/") ? "home" : "other");
};

/**
 * Reports where the app is. Nothing in it identifies the person: no address, balance or label.
 * The desktop app has no lock: it asks for the password at every signature. It counts as locked
 * only while no wallet is set up.
 */
export const statusCommand = (
  meta: CommandMeta,
  host: DesktopCommandHost
): CommandDefinition<undefined, z.infer<typeof output>> => ({
  ...meta,
  input: noInput,
  output,
  handler: () => {
    const { accounts, networks } = host.getState();
    return {
      screen: currentScreen(host),
      isLocked: accounts.items.length === 0,
      network: networks.current.name,
      accountCount: accounts.items.length,
    };
  },
});
