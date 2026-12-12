import {
  BeaconMessageType,
  type OperationRequestOutput,
  type OperationResponseInput,
} from "@ecadlabs/beacon-wallet";
import { type TezosToolkit } from "@taquito/taquito";
import { useAppForm, useDynamicModalContext, useFormSelector } from "@maroni/components";
import {
  type EstimatedAccountOperations,
  NetworkMismatchError,
  executeOperations,
  totalFee,
} from "@maroni/core";
import { WalletClient, useAsyncActionHandler } from "@maroni/state";
import { ChainMismatchError } from "@maroni/tezos";
import { getErrorContext } from "@maroni/utils";

import { SuccessStep } from "../SuccessStep";

export const useSignWithBeacon = (
  operation: EstimatedAccountOperations,
  message: OperationRequestOutput
) => {
  const { isLoading: isSigning, handleAsyncAction } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();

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
      // The refusal of another network already says what happened; only the dApp can send its
      // request again. The refusal of another chain already says what to check.
      error => ({
        description:
          error instanceof NetworkMismatchError
            ? error.forDApp(message.appMetadata.name).message
            : error instanceof ChainMismatchError
              ? error.message
              : `Failed to confirm Beacon operation: ${getErrorContext(error, true).message}`,
      })
    );

  return {
    fee: totalFee(executeParams),
    isSigning,
    onSign,
    // The network the request was estimated on, even if the networks list has changed since.
    network: operation.network,
    form,
  };
};
