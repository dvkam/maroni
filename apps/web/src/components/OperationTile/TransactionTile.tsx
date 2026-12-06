import { type FlexProps, Heading, Text } from "@maroni/components/ui";
import { operationSign } from "@maroni/core";
import { type OperationDestination, useGetOperationDestination } from "@maroni/state";
import { TEZ, formatTezAmount } from "@maroni/tezos";
import { type TransactionOperation } from "@maroni/tzkt";

import { OperationTileView } from "./OperationTileView";
import { TransactionDirectionIcon } from "./TransactionDirectionIcon";
import { TzktLink } from "./TzktLink";
import { useFee } from "./useFee";
import { useOperationColor } from "./useOperationColor";
import { useOperationStatus } from "./useOperationStatus";

export const TransactionTile = ({
  operation,
  ...props
}: { operation: TransactionOperation } & FlexProps) => {
  const destination = useGetOperationDestination(
    operation.sender.address,
    operation.target?.address
  );
  const fee = useFee(operation);

  const status = useOperationStatus(operation.level, operation.status);

  return (
    <OperationTileView
      data-testid="operation-tile-transaction"
      destination={destination}
      fee={fee}
      from={operation.sender}
      icon=<TransactionDirectionIcon marginRight="8px" destination={destination} />
      operationType="Transaction"
      status={status}
      timestamp={operation.timestamp}
      title=<TransactionTileTitle
        amount={operation.amount}
        counter={operation.counter}
        destination={destination}
        hash={operation.hash}
      />
      to={operation.target}
      {...props}
    />
  );
};

export const TransactionTileTitle = ({
  amount: rawAmount,
  destination,
  counter,
  hash,
}: {
  amount: number;
  destination: OperationDestination;
  counter: number;
  hash: string;
}) => {
  const amount = formatTezAmount(rawAmount);
  const titleColor = useOperationColor(destination);
  const sign = operationSign(destination);

  return (
    <TzktLink color={titleColor} counter={counter} data-testid="title" hash={hash}>
      <Heading color={titleColor} size="sm">
        {sign} {amount}{" "}
        <Text display="inline" color={titleColor} fontWeight={400}>
          {TEZ}
        </Text>
      </Heading>
    </TzktLink>
  );
};
