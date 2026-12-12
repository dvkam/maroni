import { FormSubmitButton, useAppForm } from "@maroni/components";

import { LockIcon } from "../../../../assets/icons";
import { FieldErrorMessage, FormFieldControl } from "../../../FormFields";
import {
  type PasswordFieldError,
  PasswordInput,
  validatePassword,
  validateStrongPassword,
} from "../../../PasswordInput";
import { ModalContentWrapper } from "../../ModalContentWrapper";

type ConfirmPasswordFormValues = {
  password: string;
  confirm: string;
};

const validateMasterPassword = ({ value }: { value: string }): PasswordFieldError | undefined =>
  validateStrongPassword(value);

export const EnterAndConfirmPassword = ({
  onSubmit: onSubmitPassword,
  isLoading,
}: {
  onSubmit: (password: string) => void;
  isLoading: boolean;
}) => {
  const form = useAppForm({
    defaultValues: {
      password: "",
      confirm: "",
    } as ConfirmPasswordFormValues,
    onSubmit: ({ value }) => {
      onSubmitPassword(value.confirm);
    },
  });

  const validateConfirmation = ({ value }: { value: string }): string | undefined =>
    validatePassword(value, {
      required: "Confirmation is required",
      validate: val => form.getFieldValue("password") === val || "Your passwords do not match",
    });

  return (
    <ModalContentWrapper
      icon=<LockIcon />
      subtitle="Please choose a master password for Maroni. You will need to use this password in order to perform any operations within Maroni."
      title="Maroni Master Password"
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
              onMount: validateMasterPassword,
              onChange: validateMasterPassword,
            }}
          >
            {() => (
              <FormFieldControl>
                <PasswordInput
                  data-testid="password"
                  isStrengthCheckEnabled
                  placeholder="Enter master password"
                />
                <FieldErrorMessage />
              </FormFieldControl>
            )}
          </form.AppField>

          <form.AppField
            name="confirm"
            validators={{
              onChangeListenTo: ["password"],
              onMount: validateConfirmation,
              onChange: validateConfirmation,
            }}
          >
            {() => (
              <FormFieldControl marginTop="24px">
                <PasswordInput
                  data-testid="confirmation"
                  label="Confirm Password"
                  placeholder="Confirm your password"
                />
                <FieldErrorMessage />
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
            Submit
          </FormSubmitButton>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
