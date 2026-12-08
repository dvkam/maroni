import { Center, Modal, ModalCloseButton, ModalContent } from "@maroni/components/ui";

import { sendSignPayloadErrorResponse } from "./utils";
import { useSignPayloadModalContext } from "./SignPayloadModalContext";
import { ModalLoadingOverlay } from "./ModalLoadingOverlay";
import { SignPayloadModalContent } from "./SignPayloadModalContent";
import { type SigningType } from "@ecadlabs/beacon-types";

export const useSignPayloadModal = () => {
  const { isOpen, onOpen, onClose, isLoading, setSigningType, setPayload } =
    useSignPayloadModalContext();

  const onModalClose = () => {
    sendSignPayloadErrorResponse("User closed the modal");
    onClose();
  };

  return {
    modalElement: (
      <Center>
        <Modal
          autoFocus={false}
          closeOnEsc={!isLoading}
          closeOnOverlayClick={false}
          isCentered
          isOpen={isOpen}
          onClose={onModalClose}
        >
          <ModalContent>
            <ModalCloseButton />
            <SignPayloadModalContent />
            {isLoading && <ModalLoadingOverlay />}
          </ModalContent>
        </Modal>
      </Center>
    ),
    onOpen: (signingType: SigningType, payload: string) => {
      setSigningType(signingType);
      setPayload(payload);
      onOpen();
    },
  };
};
