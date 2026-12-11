import { useAppForm, useDynamicModalContext, useFormSelector } from "@maroni/components";
import { ModalContent, ModalFooter } from "@maroni/components/ui";
import { type TezosToolkit } from "@taquito/taquito";
import {
  type ApproveOrExecute,
  type EstimatedAccountOperations,
  type ImplicitAccount,
  executeOperations,
} from "@maroni/core";
import { useAsyncActionHandler } from "@maroni/state";

import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { BatchModalBody } from "../BatchModalBody";
import { SignButton } from "../SignButton";
import { SuccessStep } from "../SuccessStep";

export const SignPage = ({
  signer,
  operation,
  actionType,
  transactionCount,
}: {
  operation: EstimatedAccountOperations;
  actionType: ApproveOrExecute;
  signer: ImplicitAccount;
  // A single approve/execute `ContractCall` operation could contain multiple transactions
  // so we need to pass the transaction count by decoding the proposed multisig action separately
  transactionCount: number;
}) => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const { openWith } = useDynamicModalContext();
  const form = useAppForm({
    defaultValues: { executeParams: operation.estimates },
  });

  const executeParams = useFormSelector(form.store, state => state.values.executeParams);

  const estimatedOperations = {
    ...operation,
    estimates: executeParams,
  };

  const approveOrExecute = (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(
      async () => {
        const { opHash } = await executeOperations(
          { ...operation, estimates: form.getFieldValue("executeParams") },
          tezosToolkit
        );

        return openWith(<SuccessStep hash={opHash} />);
      },
      { title: `Failed ${actionType}` }
    );

  const title = `${actionType.charAt(0).toUpperCase() + actionType.slice(1).toLowerCase()} transaction`;

  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <BatchModalBody
            operation={estimatedOperations}
            title={title}
            transactionCount={transactionCount}
          >
            <AdvancedSettingsAccordion />
          </BatchModalBody>

          <ModalFooter>
            <form.Subscribe selector={state => state.canSubmit}>
              {canSubmit => (
                <SignButton
                  isOuterFormValid={canSubmit}
                  network={operation.network}
                  onSubmit={approveOrExecute}
                  signer={signer}
                  text={title}
                />
              )}
            </form.Subscribe>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
