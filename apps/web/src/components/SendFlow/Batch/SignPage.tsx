import {
  ListItem,
  ModalContent,
  ModalFooter,
  OrderedList,
  useBreakpointValue,
} from "@maroni/components/ui";
import { type EstimatedAccountOperations } from "@maroni/core";
import { batchesActions, useAppDispatch } from "@maroni/state";
import { type TezosToolkit } from "@taquito/taquito";

import { useDescribeOperation } from "../../BatchCart/describeOperation";
import { BatchModalBody } from "../BatchModalBody";
import { SignButton } from "../SignButton";
import { useSignPageHelpers } from "../utils";

/**
 * Signs one account's batch as a single operation, with the same helpers and sign button as
 * every other send: the network comes from the estimate, the signer has to be the account's.
 */
export const SignPage = ({
  operations: initialOperations,
}: {
  operations: EstimatedAccountOperations;
}) => {
  const { fee, operations, estimationFailed, isValid, isLoading, form, signer, onSign } =
    useSignPageHelpers(initialOperations);
  const dispatch = useAppDispatch();
  // Unknown addresses are shown whole on the page that signs them.
  const describe = useDescribeOperation({ fullAddresses: true });
  const hideBalance = useBreakpointValue({ base: true, md: false });

  const onSignBatch = async (tezosToolkit: TezosToolkit) => {
    const submitted = await onSign(tezosToolkit);
    // The batch leaves the cart once the network has accepted it, and only then: after a wrong
    // password, a refused signature or a rejection it is still there to try again.
    if (submitted) {
      dispatch(
        batchesActions.clear({
          pkh: operations.sender.address.pkh,
          network: operations.network,
        })
      );
    }
  };

  return (
    <form.AppForm>
      <ModalContent>
        <form>
          <BatchModalBody fee={fee} hideBalance={hideBalance} operation={operations}>
            <OrderedList margin="0" paddingLeft="20px" spacing="8px" data-testid="batch-operations">
              {operations.operations.map((operation, index) => (
                // The list does not change while the page is open, so the position is the row.
                <ListItem key={index} overflowWrap="anywhere">
                  {describe(operation)}
                </ListItem>
              ))}
            </OrderedList>
          </BatchModalBody>
          <ModalFooter>
            <SignButton
              isDisabled={estimationFailed}
              isLoading={isLoading}
              isOuterFormValid={isValid}
              network={operations.network}
              onSubmit={onSignBatch}
              signer={signer}
            />
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
