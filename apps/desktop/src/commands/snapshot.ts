import { type MaroniStateSnapshot } from "@maroni/components";
import { type MaroniStore } from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";

/**
 * What `window.maroniApi.state()` reports of the desktop app: the network's name, counts and
 * flags. No address, balance, label or anything else that identifies the person.
 */
export const desktopStateSnapshot = (
  state: ReturnType<MaroniStore["getState"]>,
  activeModal: string | null
): MaroniStateSnapshot => ({
  network: state.networks.current.name,
  isReadOnlyNetwork: isEtherlinkMichelson(state.networks.current),
  isOnboarded: state.accounts.items.length > 0,
  accountCount: state.accounts.items.length,
  batchCount: state.batches[state.networks.current.name]?.length ?? 0,
  // There is no lock: the password is asked for at every signature. Until a wallet is set up,
  // none is open.
  vaultLocked: state.accounts.items.length === 0,
  activeModal,
});
