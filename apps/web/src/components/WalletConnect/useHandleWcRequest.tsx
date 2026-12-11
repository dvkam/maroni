import { type PartialTezosOperation, type SigningType } from "@ecadlabs/beacon-wallet";
import { useDynamicModalContext } from "@maroni/components";
import {
  type ImplicitAccount,
  estimate,
  getSigningTypeFromPayload,
  toAccountOperations,
} from "@maroni/core";
import {
  type DappRequest,
  type DappRequestRefusal,
  type DappRequestScope,
  WcScenarioType,
  checkDappRequest,
  useAsyncActionHandler,
  useFindNetwork,
  useGetImplicitAccount,
  useGetOwnedAccountSafe,
  useNotifyDeclinedDappRequest,
  useValidateWcRequest,
  walletConnectGrants,
  walletKit,
} from "@maroni/state";
import { isEtherlinkMichelson } from "@maroni/tezos";
import { WalletConnectError, WcErrorCode, useCustomToast } from "@maroni/utils";
import { formatJsonRpcError, formatJsonRpcResult } from "@walletconnect/jsonrpc-utils";
import { type SessionTypes, type SignClientTypes, type Verify } from "@walletconnect/types";

import { store } from "../../utils/store";
import { LazySignPayloadRequestModal } from "../common/LazySignPayloadRequestModal";
import { SingleSignPage } from "../SendFlow/common/RequestSignPage";
import {
  type SdkSignPageProps,
  type SignHeaderProps,
  type SignPayloadProps,
} from "../SendFlow/utils";
export type WalletConnectAlgo = "ed25519" | "secp256k1" | "p256" | "bls" | "mldsa44";

export const getWalletConnectAlgo = (pkh: string): WalletConnectAlgo => {
  if (pkh.startsWith("tz2")) {
    return "secp256k1";
  }
  if (pkh.startsWith("tz3")) {
    return "p256";
  }
  if (pkh.startsWith("tz4")) {
    return "bls";
  }
  if (pkh.startsWith("tz5")) {
    return "mldsa44";
  }
  return "ed25519";
};

// WalletConnect's own answers for a request outside what the session was approved for.
const REFUSAL_ERRORS = {
  "unknown-dapp": "UNSUPPORTED_ACCOUNTS",
  account: "UNSUPPORTED_ACCOUNTS",
  network: "UNSUPPORTED_CHAINS",
  scope: "UNAUTHORIZED_METHOD",
} as const satisfies Record<DappRequestRefusal, string>;

// Only an origin WalletConnect's Verify API confirmed is shown; the dApp's own metadata is a claim.
const verifiedDomain = ({ verified }: Verify.Context): string | undefined => {
  if (verified.validation !== "VALID") {
    return undefined;
  }
  try {
    return new URL(verified.origin).host || undefined;
  } catch {
    return undefined;
  }
};

/**
 * @returns a function that handles a beacon message and opens a modal with the appropriate content
 *
 * For operation requests it will also try to convert the operation(s) to our {@link Operation} format,
 * estimate the fee and open the BeaconSignPage only if it succeeds
 */
export const useHandleWcRequest = () => {
  const { openWith, goBack } = useDynamicModalContext();
  const { handleAsyncActionUnsafe } = useAsyncActionHandler();
  const validateWcRequest = useValidateWcRequest();
  const getAccount = useGetOwnedAccountSafe();
  const getImplicitAccount = useGetImplicitAccount();
  const findNetwork = useFindNetwork();
  const toast = useCustomToast();
  const notifyDeclined = useNotifyDeclinedDappRequest();

  return async (
    event: {
      verifyContext: Verify.Context;
    } & SignClientTypes.BaseEventArgs<{
      request: {
        method: string;
        params: {
          account?: string;
          payload?: string;
          operations?: PartialTezosOperation[];
        };
        expiryTimestamp?: number;
      };
      chainId: string;
    }>,
    session: SessionTypes.Struct
  ) => {
    await handleAsyncActionUnsafe(async () => {
      const { id, topic, params } = event;
      const { request, chainId } = params;

      let modal;
      let onClose;

      const handleUserRejected = () => {
        if (validateWcRequest("request", id, WcScenarioType.REJECT, goBack)) {
          // dApp is waiting so we need to notify it
          const response = formatJsonRpcError(id, {
            code: WcErrorCode.USER_REJECTED,
            message: "User rejected the request",
          });
          console.info("WC request rejected by user", event, response);
          void walletKit.respondSessionRequest({ topic, response });
        }
      };

      // The protocol checks the chain and the method against the session, but not the account.
      // Resolves to true when the request was declined and answered.
      const declineUngranted = async (scope: DappRequestScope, accountPkh: string) => {
        const networkName = chainId.split(":")[1];
        const dappRequest: DappRequest = {
          peerId: topic,
          accountPkh,
          scope,
          ...(networkName ? { networkName } : {}),
        };
        const grants = walletConnectGrants(session);
        const result = checkDappRequest(grants, dappRequest);
        if (result.ok) {
          return false;
        }
        const domain = verifiedDomain(event.verifyContext);
        notifyDeclined({
          dappName: session.peer.metadata.name,
          ...(domain ? { domain } : {}),
          reason: result.reason,
          request: dappRequest,
          grants,
        });
        const { getSdkError } = await import("@walletconnect/utils");
        await walletKit.respondSessionRequest({
          topic,
          response: formatJsonRpcError(id, getSdkError(REFUSAL_ERRORS[result.reason])),
        });
        return true;
      };

      switch (request.method) {
        case "tezos_getAccounts": {
          const wcPeers = walletKit.getActiveSessions();
          if (!(topic in wcPeers)) {
            throw new WalletConnectError(
              `Unknown session ${topic}`,
              WcErrorCode.SESSION_NOT_FOUND,
              null
            );
          }
          const wcSession = wcPeers[topic];
          if (!wcSession) {
            throw new WalletConnectError(
              `Unknown session ${topic}`,
              WcErrorCode.SESSION_NOT_FOUND,
              null
            );
          }
          const accountPkh = wcSession.namespaces["tezos"]?.accounts[0]?.split(":")[2];
          if (!accountPkh) {
            throw new WalletConnectError(
              "Missing account in session",
              WcErrorCode.MISSING_ACCOUNT_IN_REQUEST,
              wcSession
            );
          }
          const signer = getImplicitAccount(accountPkh);
          const publicKey = signer.pk;
          const response = formatJsonRpcResult(id, [
            {
              algo: getWalletConnectAlgo(accountPkh),
              address: accountPkh,
              pubkey: publicKey,
            },
          ]);
          await walletKit.respondSessionRequest({ topic, response });

          toast({
            description: "Successfully provided the requested account data",
            status: "success",
          });
          return;
        }

        case "tezos_sign": {
          if (!request.params.account) {
            throw new WalletConnectError(
              "Missing account in request",
              WcErrorCode.MISSING_ACCOUNT_IN_REQUEST,
              session
            );
          }
          if (!request.params.payload) {
            throw new WalletConnectError(
              "Missing payload in request",
              WcErrorCode.INVALID_PARAMS,
              session
            );
          }
          if (await declineUngranted("sign", request.params.account)) {
            return;
          }
          const signer = getImplicitAccount(request.params.account);
          const networkName = chainId.split(":")[1];
          const network = networkName ? findNetwork(networkName) : undefined;
          if (!network) {
            throw new WalletConnectError(
              `Unsupported network ${chainId}`,
              WcErrorCode.UNSUPPORTED_CHAINS,
              session,
              chainId
            );
          }

          const signingType: SigningType = getSigningTypeFromPayload(request.params.payload);
          const signPayloadProps: SignPayloadProps = {
            appName: session.peer.metadata.name,
            appIcon: session.peer.metadata.icons[0],
            payload: request.params.payload,
            isScam: event.verifyContext.verified.isScam,
            validationStatus: event.verifyContext.verified.validation,
            signer,
            signingType,
            requestId: { sdkType: "walletconnect", id: id, topic },
          };

          modal = <LazySignPayloadRequestModal opts={signPayloadProps} />;
          onClose = () => {
            handleUserRejected();
          };
          return openWith(modal, { onClose });
        }

        case "tezos_send": {
          if (!request.params.account) {
            throw new WalletConnectError(
              "Missing account in request",
              WcErrorCode.MISSING_ACCOUNT_IN_REQUEST,
              session
            );
          }
          if (await declineUngranted("operation", request.params.account)) {
            return;
          }
          const signer = getAccount(request.params.account);
          if (!signer) {
            throw new WalletConnectError(
              `Unknown account, no signer: ${request.params.account}`,
              WcErrorCode.INTERNAL_SIGNER_IS_MISSING,
              session
            );
          }
          const operation = toAccountOperations(
            request.params.operations ?? [],
            signer as ImplicitAccount
          );
          const networkName = chainId.split(":")[1];
          const network = networkName ? findNetwork(networkName) : undefined;
          if (!network) {
            throw new WalletConnectError(
              `Unsupported network ${chainId}`,
              WcErrorCode.UNSUPPORTED_CHAINS,
              session
            );
          }
          const estimatedOperations = await estimate(operation, network);
          if (isEtherlinkMichelson(store.getState().networks.current)) {
            throw new WalletConnectError(
              "dApp connections are unavailable on Etherlink Michelson.",
              WcErrorCode.UNSUPPORTED_CHAINS,
              session
            );
          }
          const headerProps: SignHeaderProps = {
            network,
            appName: session.peer.metadata.name,
            appIcon: session.peer.metadata.icons[0],
            isScam: event.verifyContext.verified.isScam,
            validationStatus: event.verifyContext.verified.validation,
            requestId: { sdkType: "walletconnect", id: id, topic },
          };
          const signProps: SdkSignPageProps = {
            headerProps: headerProps,
            operation: estimatedOperations,
          };

          modal = <SingleSignPage {...signProps} />;

          onClose = () => {
            handleUserRejected();
          };

          return openWith(modal, { onClose });
        }
        default:
          throw new WalletConnectError(
            `Unsupported method ${request.method}`,
            WcErrorCode.METHOD_UNSUPPORTED,
            session,
            request.method
          );
      }
    });
  };
};
