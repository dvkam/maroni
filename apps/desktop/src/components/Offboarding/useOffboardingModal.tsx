import { Modal, ModalContent, ModalOverlay, useDisclosure } from "@maroni/components/ui";
import { type PropsWithChildren, useState } from "react";

import { OffboardingForm } from "./OffboardingForm";
import colors from "../../style/colors";

/**
 * The off-boarding dialog's frame. Once off-boarding has started it is locked: the page reloads
 * when off-boarding ends, and until then nothing closes the dialog, neither Escape nor a click
 * outside, so the app behind it, whose wallet is being removed, cannot be used.
 */
export const OffboardingModalFrame = ({
  isOpen,
  isLocked,
  onClose,
  children,
}: PropsWithChildren<{ isOpen: boolean; isLocked: boolean; onClose: () => void }>) => (
  <Modal
    closeOnEsc={!isLocked}
    closeOnOverlayClick={!isLocked}
    isCentered
    isOpen={isOpen}
    onClose={() => {
      if (!isLocked) {
        onClose();
      }
    }}
  >
    <ModalOverlay />
    <ModalContent background={colors.gray[900]}>{children}</ModalContent>
  </Modal>
);

export const useOffboardingModal = () => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [isLocked, setIsLocked] = useState(false);

  return {
    modalElement: (
      <OffboardingModalFrame isLocked={isLocked} isOpen={isOpen} onClose={onClose}>
        <OffboardingForm onStart={() => setIsLocked(true)} />
      </OffboardingModalFrame>
    ),
    onOpen,
  };
};
