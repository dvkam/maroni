import {
  Box,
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
import { useDynamicModalContext } from "@maroni/components";
import { useRef } from "react";

import { WarningIcon } from "../assets/icons";
import colors from "../style/colors";

export const ConfirmationModal = ({
  title,
  description,
  buttonLabel,
  onSubmit,
}: {
  title: string;
  buttonLabel: string;
  description?: string;
  onSubmit: () => void;
}) => {
  const { onClose } = useDynamicModalContext();
  const onClick = () => {
    onSubmit();
    onClose();
  };
  // The dialog opens with the focus on Cancel: an Enter or Space pressed as it appears keeps
  // things as they are rather than doing what the dialog warns about.
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalContent initialFocus={cancelRef}>
      <ModalHeader marginBottom="10px" textAlign="center">
        <Box>
          <WarningIcon width="40px" height="40px" marginBottom="16px" />
        </Box>
        <Heading>{title}</Heading>
        <ModalCloseButton />
      </ModalHeader>
      {description && (
        <ModalBody>
          <Text color={colors.gray[400]} textAlign="center" data-testid="description">
            {description}
          </Text>
        </ModalBody>
      )}
      {/* Cancel stands next to the action, as on the app's other questions: Cancel first, the
          action after it. */}
      <ModalFooter>
        <Flex gap="12px" width="100%">
          <Button ref={cancelRef} flex="1" onClick={onClose} size="lg" variant="tertiary">
            Cancel
          </Button>
          <Button flex="1" onClick={onClick} size="lg" variant="warning">
            {buttonLabel}
          </Button>
        </Flex>
      </ModalFooter>
    </ModalContent>
  );
};
