import { Center, Modal, ModalCloseButton, ModalContent } from "@maroni/components/ui";
import { getLogger } from "@maroni/utils";

import { LoginModalContent } from "./LoginModalContent";
import { sendLoginErrorResponse } from "./utils";

import { useLoginModalContext } from "./LoginModalContext";
import { useEmbedApp } from "./EmbedAppContext";
import { ModalLoadingOverlay } from "./ModalLoadingOverlay";

export const useLoginModal = () => {
  const { isOpen, onOpen, onClose, isLoading } = useLoginModalContext();
  const { getNetwork, getDAppOrigin } = useEmbedApp();

  const onModalClose = () => {
    sendLoginErrorResponse("User closed the modal");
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
            <LoginModalContent />
            {isLoading && <ModalLoadingOverlay />}
          </ModalContent>
        </Modal>
      </Center>
    ),
    onOpen: () => {
      getLogger().trackEvent?.("login_modal_opened", {
        network: getNetwork(),
        dAppOrigin: getDAppOrigin(),
      });
      onOpen();
    },
  };
};
