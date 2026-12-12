import {
  Button,
  type ButtonProps,
  Center,
  Flex,
  Heading,
  type LinkProps,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type ReactNode, useRef } from "react";

import { useColor } from "../../styles/useColor";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";

type ConfirmationModalProps = {
  title: string;
  buttonLabel: string;
  // Rendered as React children, never as HTML. Use elements such as <b> for emphasis.
  description?: ReactNode;
  onSubmit: () => void;
  closeOnSubmit?: boolean;
  type?: ButtonProps["variant"];
  props?: ButtonProps & LinkProps;
};

export const ConfirmationModal = ({
  title,
  description,
  buttonLabel,
  onSubmit,
  closeOnSubmit = true,
  type = "alert",
  props,
}: ConfirmationModalProps) => {
  const { onClose } = useDynamicModalContext();
  const onClick = () => {
    onSubmit();
    if (closeOnSubmit) {
      onClose();
    }
  };

  const color = useColor();
  // The dialog opens with the focus on Cancel: an Enter or Space pressed as it appears keeps
  // things as they are rather than doing what the dialog asks about.
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalContent initialFocus={cancelRef}>
      <ModalHeader>
        <Heading size="xl">{title}</Heading>
        <ModalBackButton />
        <ModalCloseButton />
      </ModalHeader>
      {description && (
        <ModalBody>
          <Center>
            <Text
              width="full"
              maxWidth="410px"
              color={color("700")}
              fontWeight="400"
              textAlign="center"
              whiteSpace="pre-line"
              size="md"
            >
              {description}
            </Text>
          </Center>
        </ModalBody>
      )}
      {/* Cancel stands next to the action, where the thumb and the eye already are, as on the
          app's other questions: Cancel first, the action after it. */}
      <ModalFooter>
        <Flex gap="12px" width="full">
          <Button ref={cancelRef} flex="1" onClick={onClose} variant="secondary">
            Cancel
          </Button>
          <Button flex="1" onClick={onClick} variant={type} {...props}>
            {buttonLabel}
          </Button>
        </Flex>
      </ModalFooter>
    </ModalContent>
  );
};
