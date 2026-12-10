import {
  BeaconMessageType,
  type OperationRequestOutput,
  type OperationResponseInput,
} from "@ecadlabs/beacon-wallet";
import { type TezosToolkit } from "@taquito/taquito";
import { useAppForm, useDynamicModalContext, useFormSelector } from "@maroni/components";
import { type EstimatedAccountOperations, executeOperations, totalFee } from "@maroni/core";
import { WalletClient, useAsyncActionHandler, useFindNetwork } from "@maroni/state";

import { SuccessStep } from "../SuccessStep";

export const useSignWithBeacon = (
  operation: EstimatedAccountOperations,
  message: OperationRequestOutput
) => {
  const { isLoading: isSigning, handleAsyncAction } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();
  const findNetwork = useFindNetwork();

  const form = useAppForm({ defaultValues: { executeParams: operation.estimates } });
  const executeParams = useFormSelector(form.store, state => state.values.executeParams);

  const onSign = async (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(
      async () => {
        const { opHash } = await executeOperations(
          { ...operation, estimates: form.getFieldValue("executeParams") },
          tezosToolkit
        );

        const response: OperationResponseInput = {
          type: BeaconMessageType.OperationResponse,
          id: message.id,
          transactionHash: opHash,
        };
        await WalletClient.respond(response);

        return openWith(<SuccessStep hash={opHash} />);
      },
      error => ({
        description: `Failed to confirm Beacon operation: ${error.message}`,
      })
    );

  return {
    fee: totalFee(executeParams),
    isSigning,
    onSign,
    network: findNetwork(message.network.type),
    form,
  };
};
