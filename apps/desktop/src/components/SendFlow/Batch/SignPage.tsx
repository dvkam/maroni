import { ModalContent, ModalFooter } from "@maroni/components/ui";
import { type EstimatedAccountOperations } from "@maroni/core";

import { BatchModalBody } from "../BatchModalBody";
import { OperationSignerSelector } from "../OperationSignerSelector";
import { SignButton } from "../SignButton";
import { headerText } from "../SignPageHeader";
import { useSignPageHelpers } from "../utils";

export const SignPage = ({
  initialOperations,
}: {
  initialOperations: EstimatedAccountOperations;
}) => {
  const { operations, estimationFailed, isLoading, signer, form, reEstimate, onSign } =
    useSignPageHelpers(initialOperations, "batch");
  const title = headerText(operations.type, "batch");
  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <BatchModalBody
            operation={operations}
            title={title}
            transactionCount={operations.operations.length}
          />

          <OperationSignerSelector
            isLoading={isLoading}
            operationType={operations.type}
            reEstimate={reEstimate}
            sender={operations.sender}
          />

          <ModalFooter>
            <form.Subscribe selector={state => state.canSubmit}>
              {canSubmit => (
                <SignButton
                  isDisabled={estimationFailed}
                  isLoading={isLoading}
                  isOuterFormValid={canSubmit}
                  network={operations.network}
                  onSubmit={onSign}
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
