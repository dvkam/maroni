import { FormSubmitButton, useAppForm } from "@maroni/components";
import { type CheckPassword, usePasswordCheck } from "@maroni/state";

import { LockIcon } from "../../../../assets/icons";
import { PasswordField, validatePassword } from "../../../PasswordInput";
import { ModalContentWrapper } from "../../ModalContentWrapper";

const validateRequiredPassword = ({ value }: { value: string }): string | undefined =>
  validatePassword(value);

export const EnterPassword = ({
  onSubmit: onSubmitPassword,
  isLoading,
}: {
  /**
   * Runs what the password is for. Its check of the password goes through `checkPassword`, so
   * that a wrong one is said at the field.
   */
  onSubmit: (password: string, checkPassword: CheckPassword) => Promise<unknown> | void;
  isLoading: boolean;
}) => {
  const passwordCheck = usePasswordCheck();
  const form = useAppForm({
    defaultValues: {
      password: "",
    },
    onSubmit: async ({ value }) => {
      await onSubmitPassword(value.password, passwordCheck.run);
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
            {() => <PasswordField check={passwordCheck} data-testid="password" />}
          </form.AppField>

          <FormSubmitButton width="100%" marginTop="32px" isLoading={isLoading} size="lg">
            Submit
          </FormSubmitButton>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
