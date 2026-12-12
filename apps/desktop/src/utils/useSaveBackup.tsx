import {
  Modal,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  useDisclosure,
} from "@maroni/components/ui";
import { useDownloadBackupFile } from "@maroni/state";

import { MasterPassword } from "../components/Onboarding/masterPassword/MasterPassword";
import { type NewPasswordCopy } from "../components/Onboarding/masterPassword/password/EnterAndConfirmPassword";

// A wallet with no seed phrase or secret key (Ledger and social accounts only) has no password
// in Maroni: the one chosen here protects the file alone, and nothing keeps it.
const BACKUP_FILE_PASSWORD_COPY: NewPasswordCopy = {
  title: "Backup File Password",
  subtitle:
    "Choose a password for this backup file. You will need it to restore your wallet from the file. Maroni does not keep it.",
  placeholder: "Enter a password for the file",
};

/**
 * Download backup file: asks for the wallet's password, or has one chosen where the wallet has
 * none, and saves the backup file encrypted as a whole with it. The password goes to the
 * encryption and nowhere else; the dialog that held it closes once the file is saved.
 */
export const useSaveBackup = () => {
  const { isOpen, onClose, onOpen } = useDisclosure();
  const downloadBackupFile = useDownloadBackupFile({ encrypted: true });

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
            newPasswordCopy={BACKUP_FILE_PASSWORD_COPY}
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
