import {
  type Network as BeaconNetwork,
  type WalletRequestOutputMessage,
} from "@ecadlabs/beacon-wallet";
import { useDynamicModalContext } from "@maroni/components";
import { type ImplicitAccount, estimate, toAccountOperations } from "@maroni/core";
import {
  WalletClient,
  rejectUnsupportedBeaconV3Request,
  useAsyncActionHandler,
  useCheckBeaconRequestGrant,
  useFindNetwork,
  useGetImplicitAccount,
  useGetOwnedAccountSafe,
  useRemoveBeaconPeerBySenderId,
} from "@maroni/state";
import { type Network, isEtherlinkMichelson } from "@maroni/tezos";
import {
  BeaconError,
  BeaconErrorType,
  BeaconMessageType,
  CustomError,
  getErrorContext,
} from "@maroni/utils";

import { PermissionRequestModal } from "./PermissionRequestModal";
import { LazySignPayloadRequestModal } from "../common/LazySignPayloadRequestModal";
import { LazySingleSignPage } from "../SendFlow/common/LazySingleSignPage";
import {
  type SdkSignPageProps,
  type SignHeaderProps,
  type SignPayloadProps,
} from "../SendFlow/utils";

import { store } from "../../utils/store";

/**
 * @returns a function that handles a beacon message and opens a modal with the appropriate content
 *
 * For operation requests it will also try to convert the operation(s) to our {@link Operation} format,
 * estimate the fee and open the SingleSignPage only if it succeeds
 */
export const useHandleBeaconMessage = () => {
  const { openWith, isOpen, canBeOverridden } = useDynamicModalContext();
  const { handleAsyncAction } = useAsyncActionHandler();
  const getAccount = useGetOwnedAccountSafe();
  const getImplicitAccount = useGetImplicitAccount();
  const findNetwork = useFindNetwork();
  const removePeer = useRemoveBeaconPeerBySenderId();
  const isGranted = useCheckBeaconRequestGrant();
  let lastProcessedMessageId: string | null = null;

  // Beacon SDK expects errorData for TRANSACTION_INVALID_ERROR only and as an array of RPC errors
  const respondWithError = async (
    messageId: string,
    errorType: BeaconErrorType,
    errorData?: Array<Record<string, unknown>>
  ) => {
    if (messageId !== lastProcessedMessageId) {
      lastProcessedMessageId = messageId;
      console.info("[respondWithError] sending response", messageId, errorType, errorData);
      await WalletClient.respond({
        id: messageId,
        type: BeaconMessageType.Error,
        errorType,
        errorData,
      });
    } else {
      console.info("[respondWithError] response already sent", messageId, errorType, errorData);
    }
  };

  // we should confirm that we support the network that the beacon request is coming from
  const checkNetwork = ({
    network: beaconNetwork,
  }: {
    id: string;
    network: BeaconNetwork;
  }): Network => {
    const network = findNetwork(beaconNetwork.type);

    if (!network) {
      throw new BeaconError(
        `Got Beacon request from an unknown network: ${JSON.stringify(
          beaconNetwork
        )}. Please add it to the networks list and retry.`,
        BeaconErrorType.NETWORK_NOT_SUPPORTED
      );
    }

    return network;
  };

  return (message: WalletRequestOutputMessage) => {
    if ("message" in message) {
      return rejectUnsupportedBeaconV3Request(message);
    }
    if (isEtherlinkMichelson(store.getState().networks.current)) {
      return WalletClient.respond({
        id: message.id,
        type: BeaconMessageType.Error,
        errorType: BeaconErrorType.NETWORK_NOT_SUPPORTED,
      });
    }

    void handleAsyncAction(
      async () => {
        let modal;
        let onClose;

        if (isOpen && !canBeOverridden) {
          const errMessage = `Rejected request from dApp ${message.appMetadata.name}. Wallet is busy waiting for user answer for the previous request`;
          console.error(errMessage);
          throw new CustomError(errMessage);
        }

        // eslint-disable-next-line @typescript-eslint/switch-exhaustiveness-check
        switch (message.type) {
          case BeaconMessageType.PermissionRequest: {
            checkNetwork(message);
            modal = <PermissionRequestModal request={message} />;
            onClose = async () => {
              await respondWithError(message.id, BeaconErrorType.NOT_GRANTED_ERROR);
              await removePeer(message.senderId);
            };
            break;
          }
          case BeaconMessageType.SignPayloadRequest: {
            if (!(await isGranted(message, "sign"))) {
              return respondWithError(message.id, BeaconErrorType.NOT_GRANTED_ERROR);
            }
            const signer = getImplicitAccount(message.sourceAddress);
            const signPayloadProps: SignPayloadProps = {
              appName: message.appMetadata.name,
              appIcon: message.appMetadata.icon,
              payload: message.payload,
              signer: signer,
              signingType: message.signingType,
              requestId: { sdkType: "beacon", id: message.id },
            };
            modal = <LazySignPayloadRequestModal opts={signPayloadProps} />;
            onClose = async () => {
              await respondWithError(message.id, BeaconErrorType.ABORTED_ERROR);
            };
            break;
          }
          case BeaconMessageType.OperationRequest: {
            if (!(await isGranted(message, "operation"))) {
              return respondWithError(message.id, BeaconErrorType.NOT_GRANTED_ERROR);
            }
            const network = checkNetwork(message);
            const signer = getAccount(message.sourceAddress);
            if (!signer) {
              throw new BeaconError(
                `Unknown account: ${message.sourceAddress}`,
                BeaconErrorType.NO_PRIVATE_KEY_FOUND_ERROR
              );
            }

            const operation = toAccountOperations(
              message.operationDetails,
              signer as ImplicitAccount
            );
            const estimatedOperations = await estimate(operation, network);
            const headerProps: SignHeaderProps = {
              network: network,
              appName: message.appMetadata.name,
              appIcon: message.appMetadata.icon,
              requestId: { sdkType: "beacon", id: message.id },
            };
            const signProps: SdkSignPageProps = {
              headerProps: headerProps,
              operation: estimatedOperations,
            };

            modal = <LazySingleSignPage {...signProps} />;

            onClose = () => respondWithError(message.id, BeaconErrorType.ABORTED_ERROR);

            break;
          }
          default: {
            // TODO: Open a modal with an unknown operation instead
            throw new BeaconError(
              `Unknown Beacon message type: ${message.type}`,
              BeaconErrorType.UNKNOWN_ERROR
            );
          }
        }

        if (isEtherlinkMichelson(store.getState().networks.current)) {
          return respondWithError(message.id, BeaconErrorType.NETWORK_NOT_SUPPORTED);
        }
        return openWith(modal, { onClose });
      },
      error => {
        const context = getErrorContext(error);
        const errorType =
          ("errorType" in error
            ? (error as { errorType?: BeaconErrorType }).errorType
            : undefined) || BeaconErrorType.UNKNOWN_ERROR;

        void respondWithError(message.id, errorType);
        return { description: `Error while processing Beacon request: ${context.description}` };
      }
    );

    return undefined;
  };
};
