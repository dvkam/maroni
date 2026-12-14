import { Heading, ListItem, ModalContent, ModalFooter, OrderedList } from "@maroni/components/ui";
import { type EstimatedAccountOperations } from "@maroni/core";
import { useDescribeOperation } from "@maroni/state";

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
  const describe = useDescribeOperation({ fullAddresses: true, exactAmounts: true });
  // Each multisig lambda operation is prepended with CONS. Only the review is reversed.
  const reviewedOperations =
    operations.type === "proposal" ? operations.operations.toReversed() : operations.operations;
  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <BatchModalBody
            operation={operations}
            title={title}
            transactionCount={operations.operations.length}
          >
            {operations.type === "proposal" && (
              <Heading as="h3" marginBottom="12px" size="sm">
                Execution order
              </Heading>
            )}
            <OrderedList
              aria-label="Operations, in this order"
              data-testid="batch-operations"
              margin="0"
              maxHeight="min(40vh, 320px)"
              overflowY="auto"
              paddingLeft="24px"
              paddingRight="8px"
              spacing="12px"
              tabIndex={0}
            >
              {reviewedOperations.map((operation, index) => (
                // Re-estimating the signer does not change this list.
                <ListItem key={index} overflowWrap="anywhere">
                  {describe(operation)}
                </ListItem>
              ))}
            </OrderedList>
          </BatchModalBody>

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
