import type { Network as BeaconNetwork } from "@ecadlabs/beacon-wallet";
import { formatPkh } from "@maroni/tezos";
import { useCustomToast } from "@maroni/utils";
import { useRef } from "react";

import { WalletClient } from "../beacon/WalletClient";
import { useGetOwnedAccountSafe } from "../hooks/getAccountData";
import { useAppSelector } from "../hooks/useAppSelector";
import {
  type DappGrant,
  type DappRequest,
  type DappRequestRefusal,
  type DappRequestScope,
  beaconGrants,
  checkDappRequest,
} from "./checkDappRequest";
import {
  type DeclinedNoticeWindows,
  type DeclinedRequestDescription,
  declinedRequestText,
  nextDeclinedNotice,
} from "./declinedRequestNotice";

const NOTICE_DURATION_MS = 10_000;

export type DeclinedDappRequest = {
  dappName: string;
  domain?: string;
  reason: DappRequestRefusal;
  request: DappRequest;
  grants: readonly DappGrant[];
};

/**
 * Returns a function that tells the user about a dApp request Maroni declined because it was
 * not granted. Without it the dApp reports a rejection that the wallet shows no cause for.
 *
 * A request from a dApp that is not connected at all is only logged: such a dApp has no claim on
 * the user's attention.
 */
export const useNotifyDeclinedDappRequest = () => {
  const toast = useCustomToast();
  const getAccount = useGetOwnedAccountSafe();
  const windows = useRef<DeclinedNoticeWindows>(new Map());

  return ({ dappName, domain, reason, request, grants }: DeclinedDappRequest) => {
    console.warn("Declined a dApp request that was not granted", reason, request);
    if (reason === "unknown-dapp") {
      return;
    }

    const describe = (): DeclinedRequestDescription => {
      const dapp = { dappName, ...(domain ? { domain } : {}) };
      if (reason === "account") {
        return {
          ...dapp,
          reason,
          accountLabel: getAccount(request.accountPkh)?.label ?? formatPkh(request.accountPkh),
        };
      }
      if (reason === "network") {
        return {
          ...dapp,
          reason,
          requestedNetwork: request.networkName ?? "",
          connectedNetworks: [
            ...new Set(
              grants
                .filter(
                  grant =>
                    grant.peerId === request.peerId && grant.accountPkh === request.accountPkh
                )
                .map(grant => grant.networkName)
            ),
          ],
        };
      }
      return { ...dapp, reason, scope: request.scope };
    };

    const next = nextDeclinedNotice(windows.current, request.peerId, Date.now());
    windows.current = next.windows;
    const { step } = next;
    const options = {
      id: step.noticeId,
      description: declinedRequestText(
        describe(),
        step.action === "update" ? step.furtherDeclined : 0
      ),
      status: "warning",
      isClosable: true,
      duration: NOTICE_DURATION_MS,
    };
    if (step.action === "show") {
      toast(options);
    } else {
      toast.update?.(step.noticeId, options);
    }
  };
};

type BeaconRequest = {
  senderId: string;
  sourceAddress: string;
  appMetadata: { name: string };
  network?: BeaconNetwork;
};

/**
 * Returns a function that checks a Beacon request against the grants of the dApp that sent it.
 *
 * It resolves to false, and tells the user, when the request was not granted. The caller then
 * answers the dApp and opens nothing.
 */
export const useCheckBeaconRequestGrant = () => {
  const connections = useAppSelector(s => s.beacon);
  const notifyDeclined = useNotifyDeclinedDappRequest();

  return async (message: BeaconRequest, scope: DappRequestScope): Promise<boolean> => {
    const grants = beaconGrants(await WalletClient.getPermissions(), connections);
    const request: DappRequest = {
      peerId: message.senderId,
      accountPkh: message.sourceAddress,
      scope,
      ...(message.network ? { networkName: message.network.type } : {}),
    };
    const result = checkDappRequest(grants, request);
    if (!result.ok) {
      // Beacon gives no address for a dApp that Maroni can vouch for, so the notice names it alone.
      notifyDeclined({
        dappName: message.appMetadata.name,
        reason: result.reason,
        request,
        grants,
      });
    }
    return result.ok;
  };
};
