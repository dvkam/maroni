import { type MaroniStateSnapshot } from "@maroni/components";
import { type MaroniStore } from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";

/**
 * What `window.maroniApi.state()` reports of the web app: the network's name, counts and flags.
 * No address, balance, label or anything else that identifies the person.
 */
export const webStateSnapshot = (
  state: ReturnType<MaroniStore["getState"]>,
  { isOnboarded, activeModal }: { isOnboarded: boolean; activeModal: string | null }
): MaroniStateSnapshot => ({
  network: state.networks.current.name,
  isReadOnlyNetwork: isEtherlinkMichelson(state.networks.current),
  isOnboarded,
  accountCount: state.accounts.items.length,
  batchCount: state.batches[state.networks.current.name]?.length ?? 0,
  // A tab has a wallet open while it has a current account (useHandleSession).
  vaultLocked: state.accounts.current === undefined,
  activeModal,
});
