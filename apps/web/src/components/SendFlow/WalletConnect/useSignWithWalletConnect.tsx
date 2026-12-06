import { useQueryClient } from "@tanstack/react-query";
import { type TezosToolkit } from "@taquito/taquito";
import { useDynamicModalContext } from "@maroni/components";
import { executeOperations, totalFee } from "@maroni/core";
import {
  WcScenarioType,
  applyOptimisticOperations,
  useAsyncActionHandler,
  useValidateWcRequest,
  walletKit,
} from "@maroni/state";
import { getErrorContext } from "@maroni/utils";
import { formatJsonRpcResult } from "@walletconnect/jsonrpc-utils";
import { useForm } from "react-hook-form";

import { SuccessStep } from "../SuccessStep";
import { type CalculatedSignProps, type SdkSignPageProps } from "../utils";

export const useSignWithWalletConnect = ({
  operation,
  headerProps,
}: SdkSignPageProps): CalculatedSignProps => {
  const { isLoading: isSigning, handleAsyncAction } = useAsyncActionHandler();
  const { openWith, goBack } = useDynamicModalContext();
  const validateWcRequest = useValidateWcRequest();
  const queryClient = useQueryClient();

  const form = useForm({ defaultValues: { executeParams: operation.estimates } });
  const requestId = headerProps.requestId;

  if (requestId.sdkType !== "walletconnect") {
    return {
      fee: 0,
      isSigning: false,
      onSign: async () => {},
      network: headerProps.network,
    };
  }

  const onSign = async (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(
      async () => {
        validateWcRequest("request", requestId.id, WcScenarioType.APPROVE, goBack);

        const executedOperations = { ...operation, estimates: form.watch("executeParams") };
        const { opHash } = await executeOperations(executedOperations, tezosToolkit);
        applyOptimisticOperations(queryClient, headerProps.network, executedOperations, opHash);

        try {
          const response = formatJsonRpcResult(requestId.id, {
            hash: opHash,
            operationHash: opHash,
          });
          await walletKit.respondSessionRequest({ topic: requestId.topic, response });
        } catch (error: unknown) {
          const errorContext = getErrorContext(error);
          await openWith(
            <SuccessStep dAppNotificationError={errorContext.description} hash={opHash} />,
            { canBeOverridden: true }
          );
          if (typeof error === "object" && error !== null) {
            (error as { processed?: boolean }).processed = true; // no toast for this error
          }
          throw error;
        }
        return openWith(<SuccessStep hash={opHash} />, { canBeOverridden: true });
      },
      error => ({
        description: `Failed to perform WalletConnect operation: ${error.message}`,
      })
    );

  return {
    fee: totalFee(form.watch("executeParams")),
    isSigning,
    onSign,
    network: headerProps.network,
  };
};
