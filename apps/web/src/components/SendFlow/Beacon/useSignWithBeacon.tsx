import { type OperationResponseInput } from "@ecadlabs/beacon-wallet";
import { useQueryClient } from "@tanstack/react-query";
import { type TezosToolkit } from "@taquito/taquito";
import { useDynamicModalContext } from "@maroni/components";
import { NetworkMismatchError, executeOperations, totalFee } from "@maroni/core";
import { WalletClient, applyOptimisticOperations, useAsyncActionHandler } from "@maroni/state";
import { ChainMismatchError, type ExecuteParams } from "@maroni/tezos";
import { BeaconErrorType, BeaconMessageType, getErrorContext } from "@maroni/utils";

import { SuccessStep } from "../SuccessStep";
import { type CalculatedSignProps, type SdkSignPageProps } from "../utils";

export const useSignWithBeacon = ({
  operation,
  headerProps,
  executeParams = operation.estimates,
}: SdkSignPageProps & { executeParams?: ExecuteParams[] }): CalculatedSignProps => {
  const { isLoading: isSigning, handleAsyncAction } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();
  const queryClient = useQueryClient();

  const onSign = async (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(
      async () => {
        const executedOperations = { ...operation, estimates: executeParams };
        const { opHash } = await executeOperations(executedOperations, tezosToolkit);
        applyOptimisticOperations(queryClient, headerProps.network, executedOperations, opHash);

        const response: OperationResponseInput = {
          type: BeaconMessageType.OperationResponse,
          id: headerProps.requestId.id.toString(),
          transactionHash: opHash,
        };
        await WalletClient.respond(response);

        return openWith(<SuccessStep hash={opHash} />, { canBeOverridden: true });
      },
      error => {
        const context = getErrorContext(error);
        void WalletClient.respond({
          id: headerProps.requestId.id.toString(),
          type: BeaconMessageType.Error,
          errorType: BeaconErrorType.UNKNOWN_ERROR,
        });
        // The refusal already says what happened; only the dApp can send its request again.
        if (error instanceof NetworkMismatchError) {
          return { description: error.forDApp(headerProps.appName).message };
        }
        // The refusal already says what happened and what to check.
        if (error instanceof ChainMismatchError) {
          return { description: error.message };
        }
        return { description: `Failed to confirm Beacon operation: ${context.description}` };
      }
    );

  return {
    fee: totalFee(executeParams),
    isSigning,
    onSign,
    network: headerProps.network,
  };
};
