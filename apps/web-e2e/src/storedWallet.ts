import { fileURLToPath } from "node:url";

// The browser storage of the fixture wallet, saved by flows/stored-wallet/wallet.setup.ts for the
// specs next to it. It is written by every run and ignored by git.
export const STORED_WALLET_STATE = fileURLToPath(
  new URL("../.state/stored-wallet.json", import.meta.url)
);
