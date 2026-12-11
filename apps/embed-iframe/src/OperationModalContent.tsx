import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Box,
  Flex,
  Heading,
  Text,
  VStack,
} from "@maroni/components/ui";
import * as Auth from "@maroni/social-auth";

import { MaroniLogoIcon } from "./assets/icons/MaroniLogo";
import { JsValueWrap } from "./imported/JsValueWrap";

import { getErrorContext } from "./imported/utils/getErrorContext";
import { withTimeout } from "./imported/utils/withTimeout";
import { sendOperationErrorResponse, sendResponse } from "./utils";
import { makeToolkit, prettyTezAmount } from "@maroni/tezos";
import { useEmbedApp } from "./EmbedAppContext";
import { useColor } from "./imported/style/useColor";
import { NetworkMismatchError, executeOperations, totalFee } from "@maroni/core";
import { LoginButtonComponent } from "./LoginButtonComponent";
import { useOperationModalContext } from "./OperationModalContext";
import { getDAppByOrigin } from "./ClientsPermissions";

const SIGN_TIMEOUT = 5 * 60 * 1000; // 5 minutes

export const OperationModalContent = () => {
  const { onClose, setIsLoading, estimatedOperations } = useOperationModalContext();
  const { getNetwork, getUserData, getDAppOrigin } = useEmbedApp();

  const color = useColor();
  const dAppName = getDAppByOrigin(getDAppOrigin());

  const onClick = async () => {
    setIsLoading(true);
    try {
      const { secretKey } = await withTimeout(
        async () => Auth.forIDP(getUserData()!.typeOfLogin).getCredentials(),
        SIGN_TIMEOUT
      );
      const toolkit = await makeToolkit({
        type: "social",
        secretKey,
        // The account the operation was estimated for; another sign-in is refused.
        account: estimatedOperations!.signer,
        // The network it was estimated on, even if the dApp has configured another one since.
        network: estimatedOperations!.network,
      });

      const { opHash } = await executeOperations(estimatedOperations!, toolkit);

      console.log("request sent", opHash);

      sendResponse({ type: "operation_response", opHash });
    } catch (error) {
      sendOperationErrorResponse(
        getErrorContext(
          error instanceof NetworkMismatchError ? error.forDApp(dAppName ?? getDAppOrigin()) : error
        ).description
      );
    } finally {
      setIsLoading(false);
      onClose();
    }
  };

  return (
    <VStack spacing="0">
      <Box marginBottom="10px">
        <MaroniLogoIcon />
      </Box>

      <Heading marginBottom="10px" fontSize="16px" lineHeight="22px">
        Confirm Operation
      </Heading>

      <Flex justifyContent="center" marginBottom="16px">
        <Text color={color("900")} size="sm" lineHeight="14px" textAlign="center">
          <Text as="span">{dAppName ?? getDAppOrigin()}</Text>
          <Text as="span" color={color("500")} marginLeft="5px">
            is requesting permission to sign this operation
          </Text>
        </Text>
      </Flex>

      <Accordion allowToggle width="100%" marginBottom="10px">
        <AccordionItem border="none">
          <AccordionButton>
            <Heading flex="1" textAlign="left" paddingY="6px" size="sm">
              Show Details
            </Heading>
            <AccordionIcon />
          </AccordionButton>

          <AccordionPanel width="100%">
            <JsValueWrap
              background={color("100")}
              overflowY="auto"
              maxHeight="200px"
              value={estimatedOperations!.operations}
              marginBottom="16px"
            />

            <Flex alignItems="center" justifyContent="space-between">
              <Flex marginRight="110px">
                <Text marginRight="4px" color={color("500")} size="xs">
                  Count:
                </Text>
                <Text color={color("900")} data-testid="transaction-length" size="xs">
                  {estimatedOperations!.operations.length}
                </Text>
              </Flex>

              <Flex alignItems="center" marginBottom="5px">
                <Text marginRight="4px" color={color("500")} size="xs">
                  Fee:
                </Text>
                <Text color={color("900")} data-testid="fee" size="xs">
                  {prettyTezAmount(totalFee(estimatedOperations!.estimates))}
                </Text>
              </Flex>
            </Flex>

            <Flex justifyContent="space-between">
              <Text color={color("500")} size="xs" lineHeight="14px" marginRight="5px">
                Network:
              </Text>
              <Text color={color("900")} size="xs" lineHeight="14px">
                {getNetwork()}
              </Text>
            </Flex>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>

      <LoginButtonComponent
        loginType={getUserData()!.typeOfLogin}
        prefix="Confirm with"
        onClick={() => {
          void onClick();
        }}
      />
    </VStack>
  );
};
