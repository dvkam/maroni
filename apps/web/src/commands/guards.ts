import { CommandError, type ImplicitAccount } from "@maroni/core";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { z } from "zod";

import { type WalletDialogs, type WebCommandHost } from "./host";

/**
 * The input of a command that takes none: nothing, or an empty object. The handler gets
 * undefined.
 */
export const noInput = z
  .object({})
  .strict()
  .optional()
  .transform(() => undefined);

/**
 * The account the unlocked wallet shows. Refuses when the tab is locked, and on a network where
 * the wallet shows balances only, as the app's own screens do.
 */
export const requireUnlockedWallet = (host: WebCommandHost): ImplicitAccount => {
  const { accounts, networks } = host.getState();
  const account = accounts.items.find(item => item.address.pkh === accounts.current);
  if (account === undefined) {
    throw new CommandError("The wallet is locked.");
  }
  if (isEtherlinkMichelson(networks.current)) {
    throw new CommandError(`This is not available on ${networks.current.name}.`);
  }
  return account;
};

/** Refuses what the app's own buttons do not offer an account whose seed phrase is unverified. */
export const requireVerified = (account: ImplicitAccount) => {
  if (account.type === "mnemonic" && !account.isVerified) {
    throw new CommandError("The account's seed phrase has not been verified yet.");
  }
};

/**
 * A command opens no modal or drawer on top of another, which may be a request waiting for the
 * person.
 */
export const requireNoModal = (host: WebCommandHost) => {
  if (host.isModalOpen()) {
    throw new CommandError("Another dialog is open.");
  }
};

/** The dialogs of the unlocked wallet, which are there once its screens are. */
export const requireWalletDialogs = (host: WebCommandHost): WalletDialogs => {
  const dialogs = host.walletDialogs();
  if (dialogs === null) {
    throw new CommandError("The wallet is still opening.");
  }
  return dialogs;
};
