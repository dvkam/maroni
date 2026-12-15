import { Flex, FormControl, FormLabel, ModalBody, Text } from "@maroni/components/ui";
import { type EstimatedAccountOperations } from "@maroni/core";
import { type PropsWithChildren } from "react";

import { SignPageFee } from "./SignPageFee";
import { SignPageHeader } from "./SignPageHeader";
import { useColor } from "../../styles/useColor";
import { AddressTile } from "../AddressTile/AddressTile";

/**
 * The top of a page that signs several operations at once: the network they are sent on, who
 * sends and who signs them, how many there are and their total fee. The operations themselves
 * are the children.
 */
export const BatchModalBody = ({
  operation,
  fee,
  hideBalance,
  children,
}: PropsWithChildren<{
  operation: EstimatedAccountOperations;
  fee: number;
  hideBalance?: boolean | undefined;
}>) => {
  const color = useColor();
  const count = operation.operations.length;
  const isProposal = operation.sender.address.pkh !== operation.signer.address.pkh;
  // A proposal's operations are listed as the multisig will run them, which is not queue order.
  const order = operation.type === "proposal" ? "in execution order" : "in this order";

  return (
    <>
      <SignPageHeader network={operation.network} />
      <ModalBody gap="24px">
        <FormControl>
          <FormLabel width="full">From</FormLabel>
          <AddressTile address={operation.sender.address} hideBalance={hideBalance} />
        </FormControl>
        {isProposal && (
          <FormControl>
            <FormLabel width="full">Signed by</FormLabel>
            <AddressTile address={operation.signer.address} hideBalance={hideBalance} />
          </FormControl>
        )}
        <FormControl>
          <Flex alignItems="center" justifyContent="space-between" marginBottom="12px">
            <FormLabel marginBottom="0">
              {count === 1 ? "1 operation" : `${count} operations`}, {order}
            </FormLabel>
            <SignPageFee fee={fee} />
          </Flex>
          <Text as="div" color={color("900")}>
            {children}
          </Text>
        </FormControl>
      </ModalBody>
    </>
  );
};
