import { type AppCommand, lazyAppCommand } from "@maroni/components";

import { type WebCommandHost } from "./host";
import { type WebTabRoute } from "../routePreloaders";

// Only these descriptions are part of the app's first load. A command's code, and Zod with it,
// is loaded when the command is first dispatched.

const navigation = (id: string, description: string, to: WebTabRoute) =>
  lazyAppCommand({ id, description, sensitivity: "public" }, async (host: WebCommandHost, meta) =>
    (await import("./navigation")).navigationCommand(meta, host, to)
  );

/**
 * The commands of the web app. None of them signs, sends, reveals a secret or changes a
 * setting, so none needs the person's confirmation: they show what the person could open with
 * one click, and locking only takes access away until the password is entered again. Each that
 * opens a dialog or drawer refuses while another is open.
 */
export const webCommands: readonly AppCommand<WebCommandHost>[] = [
  navigation("nav.tokens", "Shows the Tokens screen of the unlocked wallet.", "/tokens"),
  navigation("nav.nfts", "Shows the NFTs screen of the unlocked wallet.", "/nfts"),
  navigation("nav.earn", "Shows the Earn screen of the unlocked wallet.", "/earn"),
  navigation("nav.activity", "Shows the Activity screen of the unlocked wallet.", "/activity"),
  lazyAppCommand(
    {
      id: "app.status",
      description:
        "Tells which screen is shown, whether the wallet is locked, the network and the number of accounts.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./status")).statusCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "receive.open",
      description: "Opens the Receive dialog of the current account.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./receive")).receiveCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "send.open",
      description:
        "Opens the form to send tez from the current account, filled with an optional recipient and amount; sends nothing.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./send")).sendCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "onboarding.openImport",
      description: "Opens the Import wallet dialog on the welcome screen.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) =>
      (await import("./onboarding")).openImportCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "wallet.lock",
      description: "Locks the wallet; the page reloads to the lock screen after answering.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./lock")).lockCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "search.open",
      description:
        "Opens the search of the current account's tokens and NFTs, with an optional query typed in; chooses nothing.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./search")).searchCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "batch.open",
      description: "Opens the batch cart of the selected network; changes nothing in it.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./batch")).batchCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "activity.openExport",
      description: "Opens the dialog to export the current account's activity; exports nothing.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) =>
      (await import("./exportActivity")).exportActivityCommand(meta, host)
  ),
  lazyAppCommand(
    {
      id: "security.open",
      description: "Opens the Security page of the menu; changes no setting.",
      sensitivity: "public",
    },
    async (host: WebCommandHost, meta) => (await import("./security")).securityCommand(meta, host)
  ),
];
