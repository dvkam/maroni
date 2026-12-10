import { FormFieldError, FormSubmitButton, useAppForm } from "@maroni/components";
import { Flex, FormControl, FormLabel, Input, ModalBody } from "@maroni/components/ui";
import { prepareDesktopBackup, reloadWithBackup, useAsyncActionHandler } from "@maroni/state";

import { RotateIcon } from "../../../assets/icons";
import { persistor } from "../../../utils/persistor";
import { FormFieldControl } from "../../FormFields";
import { PasswordInput } from "../../PasswordInput";
import { ModalContentWrapper } from "../ModalContentWrapper";

type FormFields = {
  password: string;
  file: FileList | null;
};

const validateFile = ({ value }: { value: FileList | null }): string | undefined =>
  !value || value.length === 0 ? "File is required" : undefined;

export const RestoreBackupFile = () => {
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();

  const onSubmit = ({ file }: FormFields) =>
    handleAsyncAction(async () => {
      const backupFile = file?.[0];
      if (!backupFile) {
        return;
      }
      const backup = await prepareDesktopBackup(await backupFile.text());
      await reloadWithBackup(backup, persistor);
    });

  const form = useAppForm({
    defaultValues: {
      password: "",
      file: null,
    } as FormFields,
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  return (
    <ModalContentWrapper
      icon=<RotateIcon />
      subtitle="Select a JSON backup file and enter the password you used to encrypt it."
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
            <form.AppField name="password">
              {() => (
                <FormControl marginTop="24px">
                  <PasswordInput
                    data-testid="password-input"
                    label="Your password (if you have one)"
                  />
                </FormControl>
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
