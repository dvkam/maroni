import { type PropsWithChildren, useSyncExternalStore } from "react";

import { LockScreen } from "./LockScreen";
import { type Vault, type VaultState } from "./vault";
import { useOffboardingModal } from "../components/Offboarding/useOffboardingModal";

/** The vault's state, and a render whenever it changes. */
export const useVaultState = (vault: Vault): VaultState =>
  useSyncExternalStore(vault.subscribe, vault.getState);

/**
 * Shows the app while a wallet is being set up or is open, and the lock screen otherwise. The
 * app's screens, and the router with them, are mounted only then, so nothing of the wallet is in
 * the page while it is locked.
 */
export const VaultGate = ({ vault, children }: PropsWithChildren<{ vault: Vault }>) => {
  const state = useVaultState(vault);
  const offboarding = useOffboardingModal();

  if (state.status === "empty" || state.status === "open") {
    return children;
  }
  return (
    <>
      <LockScreen
        onChoose={vault.create}
        onOffboard={offboarding.onOpen}
        onTryAgain={() => window.location.reload()}
        onUnlock={vault.unlock}
        state={state}
      />
      {offboarding.modalElement}
    </>
  );
};
