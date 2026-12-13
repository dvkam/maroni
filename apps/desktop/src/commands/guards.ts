import { CommandError } from "@maroni/core";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { z } from "zod";

import { type DesktopCommandHost } from "./host";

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
 * Refuses while the wallet is locked, before a wallet is set up, and on a network where the app
 * shows balances only, as the app's own screens do.
 */
export const requireWallet = (host: DesktopCommandHost) => {
  if (host.isLocked()) {
    throw new CommandError("The wallet is locked.");
  }
  const { accounts, networks } = host.getState();
  if (accounts.items.length === 0) {
    throw new CommandError("No wallet is set up yet.");
  }
  if (isEtherlinkMichelson(networks.current)) {
    throw new CommandError(`This is not available on ${networks.current.name}.`);
  }
};

/** A command opens no modal on top of another, which may be a request waiting for the person. */
export const requireNoModal = (host: DesktopCommandHost) => {
  if (host.isModalOpen()) {
    throw new CommandError("Another dialog is open.");
  }
};
