import {
  Modal,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  useDisclosure,
} from "@maroni/components/ui";
import { useDownloadBackupFile } from "@maroni/state";

import { MasterPassword } from "../components/Onboarding/masterPassword/MasterPassword";

export const useSaveBackup = () => {
  const { isOpen, onClose, onOpen } = useDisclosure();
  const downloadBackupFile = useDownloadBackupFile();

  return {
    content: (
      <Modal
        autoFocus={false}
        closeOnOverlayClick={false}
        isCentered
        isOpen={isOpen}
        onClose={onClose}
      >
        <ModalContent>
          <ModalHeader>
            <ModalCloseButton />
          </ModalHeader>
          <MasterPassword
            onClose={onClose}
            onVerify={() => {
              downloadBackupFile();
              onClose();
            }}
          />
        </ModalContent>
      </Modal>
    ),
    onOpen,
  };
};
