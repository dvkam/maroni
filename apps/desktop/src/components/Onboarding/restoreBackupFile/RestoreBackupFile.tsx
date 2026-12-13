import { FormFieldError, FormSubmitButton, useAppForm } from "@maroni/components";
import { Flex, FormLabel, Input, ModalBody } from "@maroni/components/ui";
import { prepareDesktopBackup, readBackupFile, useAsyncActionHandler } from "@maroni/state";

import { RotateIcon } from "../../../assets/icons";
import { vault } from "../../../vault/appVault";
import { restorePlainBackup } from "../../../vault/restore";
import { FormFieldControl } from "../../FormFields";
import { ModalContentWrapper } from "../ModalContentWrapper";
import { type OnboardingStep } from "../OnboardingStep";
import { useIsShown } from "./useIsShown";

// A desktop backup file is a copy of the wallet's storage. One saved by this version is encrypted
// as a whole with a password, which the next step asks for (RestoreBackupPassword); one saved
// before is plain and restores without a password. The secrets in either stay encrypted with the
// wallet's password, which is asked for when they are used.
type FormFields = {
  file: FileList | null;
};

const validateFile = ({ value }: { value: FileList | null }): string | undefined =>
  !value || value.length === 0 ? "File is required" : undefined;

export const RestoreBackupFile = ({ goToStep }: { goToStep: (step: OnboardingStep) => void }) => {
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  const isShown = useIsShown();

  const onSubmit = ({ file }: FormFields) =>
    handleAsyncAction(async () => {
      const backupFile = file?.[0];
      if (!backupFile) {
        return;
      }
      const content = readBackupFile(await backupFile.text());
      // A step left while the file was read or checked goes on no further (useIsShown).
      if (!isShown()) {
        return;
      }
      if (content.encrypted) {
        goToStep({ type: "restoreBackupPassword", file: content.file });
        return;
      }
      const backup = await prepareDesktopBackup(content.text);
      if (!isShown()) {
        return;
      }
      await restorePlainBackup(backup, vault, localStorage);
    });

  const form = useAppForm({
    defaultValues: {
      file: null,
    } as FormFields,
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  return (
    <ModalContentWrapper
      icon=<RotateIcon />
      subtitle="Select a JSON backup file. If the file is encrypted, Maroni asks for its password next."
      title="Restore from Backup"
    >
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          style={{ width: "100%" }}
        >
          <ModalBody>
            <form.AppField
              name="file"
              validators={{
                onMount: validateFile,
                onChange: validateFile,
              }}
            >
              {field => (
                <FormFieldControl>
                  <FormLabel>Upload File</FormLabel>
                  <Flex>
                    <Input
                      padding="2px"
                      data-testid="file-input"
                      accept=".json"
                      name={field.name}
                      onBlur={() => field.handleBlur()}
                      onChange={event => field.handleChange(event.target.files)}
                      type="file"
                      variant="unstyled"
                    />
                  </Flex>
                  <FormFieldError data-testid="file-errors" />
                </FormFieldControl>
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
          </ModalBody>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
