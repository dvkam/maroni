import { type ImplicitAccount } from "@maroni/core";
import { type MaroniStore } from "@maroni/state";
import { type ReactElement } from "react";

import { type WebTabRoute } from "../routePreloaders";

export type OpenModalOptions = {
  /** What `window.maroniApi.state().activeModal` reports while the modal is open. */
  modalId: string;
  size?: "xl";
};

/**
 * The dialogs of the unlocked wallet, opened by the code that is loaded with it
 * (`useCommandWalletDialogs`). A command's own code then does not import them, which would make
 * the bundler split them, and what they share with the unlocked wallet, into chunks of their own.
 *
 * A dialog that its button downloads on first use is loaded first, and the loader resolves to
 * the function that opens it: the command checks again that it may open before it calls that.
 */
export type WalletDialogs = {
  readonly openReceive: (account: ImplicitAccount) => Promise<void>;
  readonly openSend: (
    account: ImplicitAccount,
    values: { recipient: string; prettyAmount: string }
  ) => Promise<void>;
  /** The asset search, opened with `query` typed into its field. */
  readonly loadAssetSearch: () => Promise<(query: string) => Promise<void>>;
  /** The batch cart of the selected network, in the drawer. */
  readonly loadBatchCart: () => Promise<() => Promise<void>>;
  /** The export dialog of the Activity screen, for `account`. */
  readonly loadActivityExport: () => Promise<(account: ImplicitAccount) => Promise<void>>;
  /** The Security page of the menu, in the drawer. */
  readonly openSecurity: () => Promise<void>;
};

/** What the web app's commands reach the app through. */
export type WebCommandHost = {
  readonly getState: MaroniStore["getState"];
  /** Whether this browser holds a wallet, unlocked in this tab or not. */
  readonly isOnboarded: () => boolean;
  /** The path of the screen the router shows. */
  readonly getPath: () => string;
  readonly navigate: (to: WebTabRoute) => Promise<void>;
  /** Whether a modal or a drawer is open; the commands open none on top of another. */
  readonly isModalOpen: () => boolean;
  readonly openModal: (content: ReactElement, options: OpenModalOptions) => Promise<void>;
  /** The dialogs of the unlocked wallet; null while it is not shown. */
  readonly walletDialogs: () => WalletDialogs | null;
  /**
   * Locks every tab as "Lock Maroni" in the menu does. The page reloads to the lock screen, and
   * every other tab goes to it too.
   */
  readonly lock: () => Promise<void>;
};
