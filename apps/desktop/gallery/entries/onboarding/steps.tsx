import { ModalCloseButton, ModalContent } from "@maroni/components/ui";
import { type EncryptedBackupFile } from "@maroni/state";
import encryptedBackup from "@maroni/test-utils/backups/EncryptedBackupV1.json";
import { mnemonic1 } from "@maroni/test-utils/mnemonic";
import { DEFAULT_DERIVATION_PATH_TEMPLATE } from "@maroni/tezos";
import { type ReactElement } from "react";

import { ModalBackButton } from "../../../src/components/ModalBackButton";
import { ChoosePassword } from "../../../src/components/Onboarding/choosePassword/ChoosePassword";
import { ConnectOptions } from "../../../src/components/Onboarding/connectOptions/ConnectOptions";
import { ConnectOrCreate } from "../../../src/components/Onboarding/connectOrCreate/ConnectOrCreate";
import { DerivationPath } from "../../../src/components/Onboarding/derivationPath/DerivationPath";
import { Eula } from "../../../src/components/Onboarding/eula/Eula";
import { MasterPassword } from "../../../src/components/Onboarding/masterPassword/MasterPassword";
import { NameAccount } from "../../../src/components/Onboarding/nameAccount/NameAccount";
import { Notice } from "../../../src/components/Onboarding/notice/Notice";
import { RestoreBackupFile } from "../../../src/components/Onboarding/restoreBackupFile/RestoreBackupFile";
import { RestoreBackupPassword } from "../../../src/components/Onboarding/restoreBackupFile/RestoreBackupPassword";
import { RestoreLedger } from "../../../src/components/Onboarding/restoreLedger/RestoreLedger";
import { RestoreMnemonic } from "../../../src/components/Onboarding/restoreMnemonic/RestoreMnemonic";
import { RestoreSecretKey } from "../../../src/components/Onboarding/restoreSecretKey/RestoreSecretKey";
import { ShowSeedphrase } from "../../../src/components/Onboarding/showSeedphrase/ShowSeedphrase";
import { VerifySeedphrase } from "../../../src/components/Onboarding/verifySeedphrase/VerifySeedphrase";
import { defineEntry } from "../../entry";

// The steps stay where they are: the gallery shows one step per state.
const stay = () => {};

// A step in the onboarding dialog as useOnboardingModal frames it: the close button, and the
// back button on every step after the first.
const Step = ({ first = false, children }: { first?: boolean; children: ReactElement }) => (
  <ModalContent>
    {!first && <ModalBackButton onClick={stay} />}
    <ModalCloseButton />
    {children}
  </ModalContent>
);

// The fixture seed phrase of the unit tests, which holds nothing on any network.
const mnemonic = { type: "mnemonic" as const, mnemonic: mnemonic1 };

// The unit tests' encrypted backup file (password "fixture backup password"), of their fixture
// accounts.
const encryptedBackupFile = encryptedBackup as EncryptedBackupFile;

// Every step of the onboarding dialog of a wallet with no account yet, in the order a new user
// meets them, then the ways to import an existing wallet.
export default defineEntry({
  opens: "modal",
  cataloged: false,
  states: {
    eula: {
      texts: ["Accept to Continue", "Continue"],
      render: () => (
        <Step first>
          <Eula goToStep={stay} />
        </Step>
      ),
    },
    "connect-or-create": {
      texts: ["Connect or Create Account", "Create a new Account"],
      render: () => (
        <Step>
          <ConnectOrCreate closeModal={stay} goToStep={stay} />
        </Step>
      ),
    },
    notice: {
      texts: ["Important Notice", "I understand"],
      render: () => (
        <Step>
          <Notice goToStep={stay} />
        </Step>
      ),
    },
    "record-seed-phrase": {
      texts: ["Record Seed Phrase", "OK, I've recorded it"],
      render: () => (
        <Step>
          <ShowSeedphrase account={mnemonic} goToStep={stay} />
        </Step>
      ),
    },
    "verify-seed-phrase": {
      texts: ["Verify Seed Phrase", "Continue"],
      render: () => (
        <Step>
          <VerifySeedphrase account={mnemonic} goToStep={stay} />
        </Step>
      ),
    },
    "name-account": {
      texts: ["Account name", "Continue"],
      render: () => (
        <Step>
          <NameAccount account={mnemonic} goToStep={stay} />
        </Step>
      ),
    },
    "master-password": {
      texts: ["Maroni Master Password", "Submit"],
      render: () => (
        <Step>
          <MasterPassword
            account={{
              ...mnemonic,
              label: "Main account",
              derivationPathTemplate: DEFAULT_DERIVATION_PATH_TEMPLATE.value,
            }}
            onClose={stay}
          />
        </Step>
      ),
    },
    // Before the Ledger and social paths of a new wallet: every desktop wallet has a password.
    "choose-password": {
      texts: [
        "Choose a Password",
        "Maroni asks for this password each time it opens. Your Ledger or social account still signs on the device or with a sign-in.",
      ],
      render: () => (
        <Step>
          <ChoosePassword closeModal={stay} goToStep={stay} next={{ type: "ledger" }} />
        </Step>
      ),
    },
    "connect-options": {
      texts: ["Connect or Import Account", "Import with Seed Phrase"],
      render: () => (
        <Step>
          <ConnectOptions goToStep={stay} />
        </Step>
      ),
    },
    "import-seed-phrase": {
      texts: ["Import Seed Phrase", "Continue"],
      render: () => (
        <Step>
          <RestoreMnemonic goToStep={stay} />
        </Step>
      ),
    },
    "derivation-path": {
      texts: ["Derivation Path", "Continue"],
      render: () => (
        <Step>
          <DerivationPath account={{ ...mnemonic, label: "Main account" }} goToStep={stay} />
        </Step>
      ),
    },
    "secret-key": {
      texts: ["Insert Secret Key", "Continue"],
      render: () => (
        <Step>
          <RestoreSecretKey goToStep={stay} />
        </Step>
      ),
    },
    "backup-file": {
      texts: [
        "Restore from Backup",
        "If the file is encrypted, Maroni asks for its password next.",
        "Import Wallet",
      ],
      render: () => (
        <Step>
          <RestoreBackupFile goToStep={stay} />
        </Step>
      ),
    },
    // The step after choosing an encrypted file; apps/web-e2e/gallery/desktop/backup-password.spec.ts
    // types a wrong password into it.
    "backup-file-password": {
      texts: [
        "Backup File Password",
        "This backup file is encrypted. Enter the password it was saved with.",
        "Import Wallet",
      ],
      render: () => (
        <Step>
          <RestoreBackupPassword file={encryptedBackupFile} />
        </Step>
      ),
    },
    ledger: {
      texts: ["Connect Ledger", "Export Public Key"],
      render: () => (
        <Step>
          <RestoreLedger account={{ type: "ledger", label: "Ledger account" }} closeModal={stay} />
        </Step>
      ),
    },
  },
});
