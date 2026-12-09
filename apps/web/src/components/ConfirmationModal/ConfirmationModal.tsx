import {
  Button,
  type ButtonProps,
  Center,
  Heading,
  type LinkProps,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Spinner,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { Suspense, lazy } from "react";

import { useColor } from "../../styles/useColor";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";

const SanitizedText = lazy(() =>
  import("./SanitizedText").then(m => ({ default: m.SanitizedText }))
);

type ConfirmationModalProps = {
  title: string;
  buttonLabel: string;
  description?: string;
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

  return (
    <ModalContent>
      <ModalHeader>
        <Heading size="xl">{title}</Heading>
        <ModalBackButton />
        <ModalCloseButton />
      </ModalHeader>
      {description && (
        <ModalBody>
          <Center>
            <Suspense fallback=<Spinner />>
              <SanitizedText
                width="full"
                maxWidth="410px"
                color={color("700")}
                fontWeight="400"
                textAlign="center"
                whiteSpace="pre-line"
                html={description}
                size="md"
              />
            </Suspense>
          </Center>
        </ModalBody>
      )}
      <ModalFooter>
        <Button width="full" onClick={onClick} variant={type} {...props}>
          {buttonLabel}
        </Button>
      </ModalFooter>
    </ModalContent>
  );
};
