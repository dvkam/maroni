import { Center, Heading, Text } from "@maroni/components/ui";
import { useIsOwnedAddress } from "@maroni/state";
import { prettyTezAmount } from "@maroni/tezos";
import {
  type DelegationOperation,
  type FinalizeUnstakeOperation,
  type OriginationOperation,
  type StakeOperation,
  type TransactionOperation,
  type UnstakeOperation,
} from "@maroni/tzkt";
import { BigNumber } from "bignumber.js";
import { useContext } from "react";

import { OperationTileContext } from "./OperationTileContext";
import colors from "../../style/colors";

const FEE_FIELDS = ["bakerFee", "storageFee", "allocationFee"] as const;

export const Fee = ({
  operation,
}: {
  operation:
    | TransactionOperation
    | DelegationOperation
    | OriginationOperation
    | StakeOperation
    | UnstakeOperation
    | FinalizeUnstakeOperation;
}) => {
  const tileContext = useContext(OperationTileContext);
  const isOwned = useIsOwnedAddress();
  const isOutgoing = isOwned(operation.sender.address);

  if (tileContext.mode === "drawer") {
    return null;
  }

  // if the wallet holder paid the fee then we show it, otherwise there is no need to
  if (!isOutgoing) {
    return null;
  }

  const totalFee = FEE_FIELDS.reduce((acc, curr) => {
    if (curr in operation) {
      const value = (operation as Partial<Record<(typeof FEE_FIELDS)[number], number>>)[curr];
      return acc.plus(value || 0);
    }

    return acc;
  }, BigNumber(0));

  if (totalFee.eq(0)) {
    return null;
  }

  return (
    <Center>
      <Heading marginRight="4px" color={colors.gray[450]} size="md">
        Fee:
      </Heading>
      <Text color={colors.gray[400]} data-testid="fee">
        {prettyTezAmount(totalFee)}
      </Text>
    </Center>
  );
};
