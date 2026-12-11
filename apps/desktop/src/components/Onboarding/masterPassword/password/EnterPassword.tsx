import { FormSubmitButton, useAppForm } from "@maroni/components";

import { LockIcon } from "../../../../assets/icons";
import { FieldErrorMessage, FormFieldControl } from "../../../FormFields";
import { PasswordInput, validatePassword } from "../../../PasswordInput";
import { ModalContentWrapper } from "../../ModalContentWrapper";

const validateRequiredPassword = ({ value }: { value: string }): string | undefined =>
  validatePassword(value);

export const EnterPassword = ({
  onSubmit: onSubmitPassword,
  isLoading,
}: {
  onSubmit: (s: string) => void;
  isLoading: boolean;
}) => {
  const form = useAppForm({
    defaultValues: {
      password: "",
    },
    onSubmit: ({ value }) => {
      onSubmitPassword(value.password);
    },
  });

  return (
    <ModalContentWrapper
      icon=<LockIcon />
      subtitle="Enter your master password for Maroni."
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
              onMount: validateRequiredPassword,
              onChange: validateRequiredPassword,
            }}
          >
            {() => (
              <FormFieldControl>
                <PasswordInput data-testid="password" />
                <FieldErrorMessage />
              </FormFieldControl>
            )}
          </form.AppField>

          <FormSubmitButton width="100%" marginTop="32px" isLoading={isLoading} size="lg">
            Submit
          </FormSubmitButton>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
