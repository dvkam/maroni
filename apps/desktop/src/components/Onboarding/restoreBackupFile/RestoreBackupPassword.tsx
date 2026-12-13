import { FormSubmitButton, useAppForm } from "@maroni/components";
import { isDecryptionError } from "@maroni/crypto";
import {
  type EncryptedBackupFile,
  decryptBackupFile,
  prepareDesktopBackup,
  sealDesktopWallet,
  useAsyncActionHandler,
  usePasswordCheck,
} from "@maroni/state";
import { CustomError } from "@maroni/utils";

import { LockIcon } from "../../../assets/icons";
import { vault } from "../../../vault/appVault";
import { restoreSealedWallet } from "../../../vault/restore";
import { PasswordField, validatePassword } from "../../PasswordInput";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { useIsShown } from "./useIsShown";

const validateRequiredPassword = ({ value }: { value: string }): string | undefined =>
  validatePassword(value);

// The file opened with its password, but its seed phrases or secret keys are encrypted with
// another one: the restored wallet could not open with a single password.
const OTHER_PASSWORD =
  "The seed phrases in this file are encrypted with another password, so Maroni can't restore it.";

/**
 * The second step of restoring an encrypted backup file: its password. The file is decrypted
 * here, sealed in memory as the desktop's encrypted records under a new key locked with the same
 * password, and written; the app then reloads to its lock screen, where that password opens the
 * restored wallet (../../../vault/restore.ts). A wrong password is said at the
 * field and changes nothing; it does not count towards the waits of a wallet stored here, as on
 * the web app's backup import (`withBackupFilePassword` in packages/state). The back button of
 * the onboarding dialog goes back to choosing a file; a restore submitted before that stops
 * without writing anything (`useIsShown`).
 */
export const RestoreBackupPassword = ({ file }: { file: EncryptedBackupFile }) => {
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  const passwordCheck = usePasswordCheck();
  const isShown = useIsShown();

  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      await handleAsyncAction(async () => {
        const text = await passwordCheck.run(async () => decryptBackupFile(file, value.password));
        if (!isShown()) {
          return;
        }
        const backup = await prepareDesktopBackup(text);
        if (!isShown()) {
          return;
        }
        // Sealed in memory with the file's password: the restored wallet opens with it.
        const sealed = await sealDesktopWallet(backup, value.password).catch((error: unknown) => {
          throw isDecryptionError(error) ? new CustomError(OTHER_PASSWORD) : error;
        });
        if (!isShown()) {
          return;
        }
        await restoreSealedWallet(sealed, vault, localStorage);
      });
    },
  });

  return (
    <ModalContentWrapper
      icon=<LockIcon />
      subtitle="This backup file is encrypted. Enter the password it was saved with."
      title="Backup File Password"
    >
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          style={{ width: "100%" }}
        >
          <form.AppField
            name="password"
            validators={{
              onMount: validateRequiredPassword,
              onChange: validateRequiredPassword,
            }}
          >
            {() => (
              <PasswordField
                // The step is about this field alone: it takes the focus when the step appears.
                autoFocus
                check={passwordCheck}
                data-testid="backup-password"
              />
            )}
          </form.AppField>

          <FormSubmitButton
            width="100%"
            marginTop="32px"
            isDisabled={isLoading}
            isLoading={isLoading}
            size="lg"
          >
            Import Wallet
          </FormSubmitButton>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
