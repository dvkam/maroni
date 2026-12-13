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
 * one click, or lock the wallet as Lock Maroni does. The batch and Security screens are opened by
 * the same names as on the web, where they are a drawer, rather than as further `nav.*` commands,
 * so that a name means the same in both apps; so is `wallet.lock`.
 *
 * There is no `onboarding.openImport`, because the desktop app's import starts only after the
 * person has accepted the terms of use in the onboarding dialog.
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
      id: "wallet.lock",
      description: "Locks the wallet; the page reloads to the lock screen after answering.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) => (await import("./lock")).lockCommand(meta, host)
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
  lazyAppCommand(
    {
      id: "search.open",
      description:
        "Opens the search of every account's tokens and NFTs, with an optional query typed in; chooses nothing.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) => (await import("./search")).searchCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "batch.open",
      description: "Shows the Batch screen of the selected network; changes nothing in it.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) => (await import("./batch")).batchCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "activity.openExport",
      description:
        "Opens the dialog to export the activity of the accounts the Operations screen shows; exports nothing.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) =>
      (await import("./exportActivity")).exportActivityCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "security.open",
      description: "Shows the Security section of the Settings screen; changes no setting.",
      sensitivity: "public",
    },
    async (host: DesktopCommandHost, meta) =>
      (await import("./security")).securityCommand(meta, host)
  ),
];
