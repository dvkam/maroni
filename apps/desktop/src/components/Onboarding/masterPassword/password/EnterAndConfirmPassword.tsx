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

/** What the form says about the password being chosen. */
export type NewPasswordCopy = {
  readonly title: string;
  readonly subtitle: string;
  readonly placeholder: string;
};

const MASTER_PASSWORD_COPY: NewPasswordCopy = {
  title: "Maroni Master Password",
  subtitle:
    "Please choose a master password for Maroni. You will need to use this password in order to perform any operations within Maroni.",
  placeholder: "Enter master password",
};

export const EnterAndConfirmPassword = ({
  onSubmit: onSubmitPassword,
  isLoading,
  copy = MASTER_PASSWORD_COPY,
}: {
  onSubmit: (password: string) => void;
  isLoading: boolean;
  /** By default, the wallet's master password is being chosen. */
  copy?: NewPasswordCopy;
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
    <ModalContentWrapper icon=<LockIcon /> subtitle={copy.subtitle} title={copy.title}>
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
                  placeholder={copy.placeholder}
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
