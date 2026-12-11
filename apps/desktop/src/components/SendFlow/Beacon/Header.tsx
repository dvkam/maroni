import { AspectRatio, Flex, Heading, Image } from "@maroni/components/ui";
import { type OperationRequestOutput } from "@ecadlabs/beacon-wallet";
import { type EstimatedAccountOperations } from "@maroni/core";

import colors from "../../../style/colors";
import { SignPageHeader } from "../SignPageHeader";
import { type SignPageMode } from "../utils";

// The network line names the network of the estimate, which the operation is sent on, as the
// wallet names it, not as the dApp's request spells it.
export const Header = ({
  operation,
  message,
  mode,
}: {
  operation: EstimatedAccountOperations;
  message: OperationRequestOutput;
  mode: SignPageMode;
}) => (
  <SignPageHeader
    mode={mode}
    network={operation.network}
    operationsType={operation.type}
    signer={operation.signer}
  >
    <Flex
      alignItems="center"
      marginTop="16px"
      padding="15px"
      borderRadius="4px"
      backgroundColor={colors.gray[800]}
    >
      <AspectRatio width="30px" marginRight="12px" ratio={1}>
        <Image
          borderRadius="4px"
          {...(message.appMetadata.icon !== undefined ? { src: message.appMetadata.icon } : {})}
        />
      </AspectRatio>
      <Heading size="sm">{message.appMetadata.name}</Heading>
    </Flex>
  </SignPageHeader>
);
