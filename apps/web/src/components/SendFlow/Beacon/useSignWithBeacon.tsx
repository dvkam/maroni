import {
  BeaconErrorType,
  BeaconMessageType,
  type OperationResponseInput,
} from "@ecadlabs/beacon-wallet";
import { useQueryClient } from "@tanstack/react-query";
import { type TezosToolkit } from "@taquito/taquito";
import { useDynamicModalContext } from "@maroni/components";
import { executeOperations, totalFee } from "@maroni/core";
import { WalletClient, applyOptimisticOperations, useAsyncActionHandler } from "@maroni/state";
import { getErrorContext } from "@maroni/utils";
import { useForm } from "react-hook-form";

import { SuccessStep } from "../SuccessStep";
import { type CalculatedSignProps, type SdkSignPageProps } from "../utils";

export const useSignWithBeacon = ({
  operation,
  headerProps,
}: SdkSignPageProps): CalculatedSignProps => {
  const { isLoading: isSigning, handleAsyncAction } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();
  const queryClient = useQueryClient();

  const form = useForm({ defaultValues: { executeParams: operation.estimates } });

  const onSign = async (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(
      async () => {
        const executedOperations = { ...operation, estimates: form.watch("executeParams") };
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
        return { description: `Failed to confirm Beacon operation: ${context.description}` };
      }
    );

  return {
    fee: totalFee(form.watch("executeParams")),
    isSigning,
    onSign,
    network: headerProps.network,
  };
};
