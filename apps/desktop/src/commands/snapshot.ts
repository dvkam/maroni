import { type MaroniStateSnapshot } from "@maroni/components";
import { type MaroniStore } from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";

/**
 * What `window.maroniApi.state()` reports of the desktop app: the network's name, counts and
 * flags. No address, balance, label or anything else that identifies the person. `locked` says
 * that the lock screen shows: a wallet is stored, and the store holds none of it.
 */
export const desktopStateSnapshot = (
  state: ReturnType<MaroniStore["getState"]>,
  activeModal: string | null,
  locked: boolean
): MaroniStateSnapshot => ({
  network: state.networks.current.name,
  isReadOnlyNetwork: isEtherlinkMichelson(state.networks.current),
  isOnboarded: locked || state.accounts.items.length > 0,
  accountCount: state.accounts.items.length,
  batchCount: state.batches[state.networks.current.name]?.length ?? 0,
  // Locked while the lock screen shows, and until a wallet is set up, when none is open.
  vaultLocked: locked || state.accounts.items.length === 0,
  activeModal,
});
