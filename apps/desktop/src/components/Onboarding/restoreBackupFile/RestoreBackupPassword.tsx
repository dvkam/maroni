import { FormSubmitButton, useAppForm } from "@maroni/components";
import {
  type EncryptedBackupFile,
  decryptBackupFile,
  prepareDesktopBackup,
  reloadWithBackup,
  useAsyncActionHandler,
  usePasswordCheck,
} from "@maroni/state";

import { LockIcon } from "../../../assets/icons";
import { persistor } from "../../../utils/persistor";
import { PasswordField, validatePassword } from "../../PasswordInput";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { useIsShown } from "./useIsShown";

const validateRequiredPassword = ({ value }: { value: string }): string | undefined =>
  validatePassword(value);

/**
 * The second step of restoring an encrypted backup file: its password. The file is decrypted
 * here and then restored as a plain one is (RestoreBackupFile). A wrong password is said at the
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
        await reloadWithBackup(backup, persistor);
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
