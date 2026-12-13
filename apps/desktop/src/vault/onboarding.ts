import { vault } from "./appVault";

/**
 * Whether the wallet being set up still needs its password chosen before an account can be
 * added. Every desktop wallet opens with a password, so a path that asks for none (Ledger, social
 * sign-in) gets a "Choose a Password" step first. Read at the moment of the click, not at render.
 */
export const needsWalletPassword = (): boolean => {
  const state = vault.getState();
  return state.status === "empty" && !state.passwordChosen;
};
