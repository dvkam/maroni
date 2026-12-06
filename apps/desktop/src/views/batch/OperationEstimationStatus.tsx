import { Center, Flex, Text } from "@maroni/components/ui";
import type { OperationContentsAndResult, OperationResultStatusEnum } from "@taquito/rpc";
import { type ReactNode } from "react";

import { CheckmarkIcon, ExclamationIcon, WarningIcon } from "../../assets/icons";
import colors from "../../style/colors";

export const OperationEstimationStatus = ({
  estimationResult,
}: {
  estimationResult: OperationContentsAndResult | undefined;
}) => {
  if (!estimationResult) {
    return null;
  }
  const status =
    "metadata" in estimationResult && "operation_result" in estimationResult.metadata
      ? (estimationResult.metadata.operation_result.status as OperationResultStatusEnum | undefined)
      : undefined;

  if (!status) {
    return null;
  }

  let icon: ReactNode;
  let textColor: string;
  let description: string;

  switch (status) {
    case "applied":
    case "backtracked":
      textColor = colors.green;
      description = "Estimated";
      icon = <CheckmarkIcon height="14.5px" />;
      break;
    case "failed":
      textColor = colors.orange;
      description = "Failed";
      icon = <WarningIcon width="12px" height="13px" stroke="currentcolor" marginX="3px" />;
      break;
    case "skipped":
      textColor = colors.orangeL;
      description = "Not Estimated";
      icon = <ExclamationIcon stroke="currentcolor" marginX="3px" />;
  }

  return (
    <Flex marginTop="8px" color={textColor} data-testid="estimation-status">
      <Center>
        {icon}
        <Text marginLeft="4px" size="xs">
          {description}
        </Text>
      </Center>
    </Flex>
  );
};
