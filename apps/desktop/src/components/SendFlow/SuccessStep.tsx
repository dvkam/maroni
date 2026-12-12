import {
  Button,
  Flex,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useNavigate } from "@tanstack/react-router";
import { useDynamicModalContext } from "@maroni/components";
import { useSelectedNetwork } from "@maroni/state";

import { WindowLinkIcon } from "../../assets/icons/WindowLink";

export const SuccessStep = ({ hash }: { hash: string }) => {
  const network = useSelectedNetwork();
  const tzktUrl = `${network.tzktExplorerUrl}/${hash}`;
  const { onClose } = useDynamicModalContext();
  const navigate = useNavigate();

  return (
    <ModalContent paddingY="20px">
      <ModalCloseButton />
      <ModalHeader textAlign="center">
        <Heading>Operation Submitted</Heading>
      </ModalHeader>
      <ModalBody>
        <Flex justifyContent="center" marginTop="10px">
          <Text color="text.dark" textAlign="center" size="sm">
            You can follow this operation's progress in the Operations section. It may take up to 30
            seconds to appear.
          </Text>
        </Flex>
      </ModalBody>
      <ModalFooter justifyContent="center" flexDirection="column" width="100%">
        <Button
          width="100%"
          onClick={() => {
            onClose();
            void navigate({ to: "/operations" });
          }}
          size="lg"
        >
          See All Operations
        </Button>
        <a href={tzktUrl} rel="noopener noreferrer" target="_blank">
          <Flex alignItems="center" marginTop="24px">
            <Button variant="CTAWithIcon">
              <Text marginRight="4px">View in TzKT</Text>
              <WindowLinkIcon stroke="currentcolor" />
            </Button>
          </Flex>
        </a>
      </ModalFooter>
    </ModalContent>
  );
};
