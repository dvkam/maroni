import { type RawPkh } from "@maroni/tezos";
import { WalletConnectError, WcErrorCode } from "@maroni/utils";
import { type ErrorResponse } from "@walletconnect/jsonrpc-utils";

import { useAppSelector } from "./useAppSelector";
import { walletConnectGrants } from "../dappRequests/checkDappRequest";
import { wcActions } from "../slices";
import { walletKit } from "../walletConnect";
import { useAppDispatch } from "./useAppDispatch";

// get a toggle to monitor updates in peer list
export const useGetWcPeerListToggle = () => {
  const wcData = useAppSelector(s => s.walletconnect);
  return wcData.peerListUpdatedToggle;
};

// report that the peer list is updated
export const useToggleWcPeerListUpdated = () => {
  const dispatch = useAppDispatch();
  return () => dispatch(wcActions.togglePeerListUpdated());
};

// remove dApp connection from WalletConnect SDK
export const useDisconnectWalletConnectPeer = () => {
  const togglePeerListUpdated = useToggleWcPeerListUpdated();
  return async (params: { topic: string; reason: ErrorResponse }) => {
    await walletKit.disconnectSession(params).then(() => togglePeerListUpdated());
    console.log("WC session deleted on user request", params);
  };
};

/**
 * Returns a function that ends the WalletConnect sessions approved for any of the given accounts,
 * telling each dApp that the user disconnected it. Sessions for other accounts stay.
 */
export const useDisconnectWalletConnectSessionsByAccounts = () => {
  const togglePeerListUpdated = useToggleWcPeerListUpdated();
  return async (pkhs: RawPkh[]) => {
    // WalletKit starts only when sessions were stored or a pairing begins; without it there are
    // no sessions to end.
    if (typeof walletKit === "undefined") {
      return;
    }
    try {
      const sessions = Object.values(walletKit.getActiveSessions()).filter(session =>
        walletConnectGrants(session).some(grant => pkhs.includes(grant.accountPkh))
      );
      if (sessions.length === 0) {
        return;
      }
      const { getSdkError } = await import("@walletconnect/utils");
      const reason = getSdkError("USER_DISCONNECTED");
      // One session that cannot be reached must not keep the others alive.
      await Promise.allSettled(
        sessions.map(async ({ topic }) => walletKit.disconnectSession({ topic, reason }))
      );
      togglePeerListUpdated();
      console.log("WC sessions of removed accounts deleted", sessions.length);
    } catch (error) {
      console.warn("Could not end the WalletConnect sessions of removed accounts", error);
    }
  };
};

export enum WcScenarioType {
  APPROVE,
  REJECT,
}

// if valid, returns true
// if invalid:
//  - on APPROVE, throws an error
//  - on REJECT, returns false
export const useValidateWcRequest =
  () =>
  (
    type: "session proposal" | "request",
    id: number,
    scenario: WcScenarioType,
    closeModalCallback: () => void
  ) => {
    let isValid = false;

    if (type === "session proposal") {
      const records = walletKit.getPendingSessionProposals();
      isValid = Object.values(records).some(request => request.id === id);
    } else {
      walletKit.getPendingSessionRequests();
      const records = walletKit.getPendingSessionRequests();
      isValid = records.some(request => request.id === id);
    }

    if (!isValid) {
      closeModalCallback();

      if (scenario === WcScenarioType.APPROVE) {
        console.warn(
          `This ${type} is not valid anymore. Check the connection on the dApp side and retry.`
        );
        throw new WalletConnectError(
          `This ${type} is not valid anymore. Check the connection on the dApp side and retry.`,
          WcErrorCode.DAPP_NOTIFICATION_FAILED,
          null
        );
      }
      return false;
    }
    return true;
  };
