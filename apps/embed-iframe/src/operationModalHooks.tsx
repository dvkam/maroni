import type { PartialTezosOperation } from "@ecadlabs/beacon-types";
import { Center, Modal, ModalCloseButton, ModalContent } from "@maroni/components/ui";

import { OperationModalContent } from "./OperationModalContent";
import {
  sendComputationErrorResponse,
  sendOperationErrorResponse,
  sendResponse,
  toSocialAccount,
  toTezosNetwork,
} from "./utils";
import { useOperationModalContext } from "./OperationModalContext";
import { ModalLoadingOverlay } from "./ModalLoadingOverlay";
import { estimate, toAccountOperations } from "@maroni/core";
import { getErrorContext } from "@maroni/utils";
import { useEmbedApp } from "./EmbedAppContext";

export const useOperationModal = () => {
  const { isOpen, onOpen, onClose, isLoading, setEstimatedOperations } = useOperationModalContext();
  const { getNetwork, getUserData } = useEmbedApp();

  const onModalClose = () => {
    sendOperationErrorResponse("User closed the modal");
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
            <OperationModalContent />
            {isLoading && <ModalLoadingOverlay />}
          </ModalContent>
        </Modal>
      </Center>
    ),
    onOpen: async (operations: PartialTezosOperation[]) => {
      try {
        const accountOperations = toAccountOperations(operations, toSocialAccount(getUserData()!));
        const estimatedOperations = await estimate(
          accountOperations,
          toTezosNetwork(getNetwork()!)
        );
        setEstimatedOperations(estimatedOperations);
        onOpen();
        sendResponse({ type: "computation_completed_response" });
      } catch (error) {
        sendComputationErrorResponse(getErrorContext(error).description);
        onClose();
      }
    },
  };
};
