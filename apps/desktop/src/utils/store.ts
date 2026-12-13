import { makeStore } from "@maroni/state";

// The app's store. It starts in memory; the vault connects it to the encrypted wallet in storage
// once the wallet is unlocked or set up (../vault/vault.ts).
export const store = makeStore();
