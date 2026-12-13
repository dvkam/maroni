import {
  Modal,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  useDisclosure,
} from "@maroni/components/ui";
import { useDownloadStoreBackupFile } from "@maroni/state";

import { MasterPassword } from "../components/Onboarding/masterPassword/MasterPassword";

/**
 * Download backup file: asks for the wallet's password, and saves the wallet encrypted as a whole
 * with it. The file is made from the open wallet in the store, not from storage, which is
 * encrypted with a key of this computer's; it holds neither the password nor that key. Every
 * desktop wallet has a password, so there is no other to choose. The password goes to the
 * encryption and nowhere else; the dialog that held it closes once the file is saved.
 */
export const useSaveBackup = () => {
  const { isOpen, onClose, onOpen } = useDisclosure();
  const downloadBackupFile = useDownloadStoreBackupFile();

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
            onVerify={async password => {
              await downloadBackupFile(password);
              onClose();
            }}
          />
        </ModalContent>
      </Modal>
    ),
    onOpen,
  };
};
