import { type AppCommand, lazyAppCommand } from "@maroni/components";

import { type DesktopCommandHost, type DesktopNavRoute } from "./host";

// Only these descriptions are part of the app's first load. A command's code, and Zod with it,
// is loaded when the command is first dispatched.

const navigation = (id: string, description: string, to: DesktopNavRoute) =>
  lazyAppCommand(
    { id, description, sensitivity: "public" },
    async (host: DesktopCommandHost, meta) =>
      (await import("./navigation")).navigationCommand(meta, host, to)
  );

/**
 * The commands of the desktop app. None of them signs, sends, reveals a secret or changes a
 * setting, so none needs the person's confirmation: they show what the person could open with
 * one click.
 *
 * The desktop app has no lock, so it has no `wallet.lock`; and no `onboarding.openImport`,
 * because its import starts only after the person has accepted the terms of use in the
 * onboarding dialog.
 */
export const desktopCommands: readonly AppCommand<DesktopCommandHost>[] = [
  navigation("nav.home", "Shows the Accounts screen.", "/home"),
  navigation("nav.tokens", "Shows the Tokens screen.", "/tokens"),
  navigation("nav.nfts", "Shows the NFTs screen.", "/nfts"),
  navigation("nav.activity", "Shows the Activity screen.", "/operations"),
  lazyAppCommand(
    {
      id: "app.status",
      description:
        "Tells which screen is shown, whether the wallet is locked, the network and the number of accounts.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) => (await import("./status")).statusCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "receive.open",
      description: "Opens the Receive dialog of the current account.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) => (await import("./receive")).receiveCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "send.open",
      description:
        "Opens the form to send tez, filled with an optional recipient and amount; the person picks the account, and nothing is sent.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) => (await import("./send")).sendCommand(meta, host)
  ),
];
