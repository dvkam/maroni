import { Flex, FormLabel, ModalBody, Text } from "@maroni/components/ui";
import { type EstimatedAccountOperations, totalFee } from "@maroni/core";
import { type PropsWithChildren } from "react";

import { FormPageHeader } from "./FormPageHeader";
import { SignPageFee } from "./SignPageFee";
import { SignPageNetwork, subTitle } from "./SignPageHeader";
import colors from "../../style/colors";
import { AddressTile } from "../AddressTile/AddressTile";

export const BatchModalBody = ({
  title,
  operation,
  transactionCount,
  children,
}: PropsWithChildren<{
  title: string;
  operation: EstimatedAccountOperations;
  transactionCount: number;
}>) => {
  const modalSubTitle = subTitle(operation.signer);
  return (
    <>
      <FormPageHeader
        {...(modalSubTitle !== undefined ? { subTitle: modalSubTitle } : {})}
        title={title}
      >
        <SignPageNetwork network={operation.network} />
      </FormPageHeader>
      <ModalBody>
        <FormLabel>From</FormLabel>
        <AddressTile address={operation.sender.address} />
        {operation.sender.address.pkh !== operation.signer.address.pkh && (
          <>
            <FormLabel marginTop="16px">Signed by</FormLabel>
            <AddressTile address={operation.signer.address} />
          </>
        )}
        <Flex alignItems="center" justifyContent="space-between" marginY="12px" paddingX="4px">
          <Flex>
            <Text marginRight="4px" color={colors.gray[450]} size="sm">
              Transactions:
            </Text>
            <Text color={colors.gray[400]} data-testid="transaction-length" size="sm">
              {transactionCount}
            </Text>
          </Flex>
          <SignPageFee fee={totalFee(operation.estimates)} />
        </Flex>
        {children}
      </ModalBody>
    </>
  );
};
