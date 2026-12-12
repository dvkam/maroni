import { FormSubmitButton, useAppForm, useDynamicModalContext } from "@maroni/components";
import {
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  useToast,
} from "@maroni/components/ui";
import {
  changeMnemonicPassword,
  useAppDispatch,
  useAsyncActionHandler,
  usePasswordCheck,
} from "@maroni/state";

import colors from "../../style/colors";
import { FieldErrorMessage, FormFieldControl } from "../FormFields";
import {
  PasswordField,
  type PasswordFieldError,
  PasswordInput,
  validatePassword,
  validateStrongPassword,
} from "../PasswordInput";

type ChangePasswordFormValues = {
  currentPassword: string;
  newPassword: string;
  newPasswordConfirmation: string;
};

const validateCurrentPassword = ({ value }: { value: string }): string | undefined =>
  validatePassword(value, { required: "Current password is required" });

export const ChangePasswordForm = () => {
  const { onClose } = useDynamicModalContext();
  const toast = useToast();
  const dispatch = useAppDispatch();
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  const currentPasswordCheck = usePasswordCheck();

  const onSubmit = async ({
    currentPassword,
    newPassword,
    newPasswordConfirmation,
  }: ChangePasswordFormValues) => {
    if (currentPassword === newPassword || newPassword !== newPasswordConfirmation) {
      return;
    }

    return handleAsyncAction(async () => {
      await currentPasswordCheck.run(async () =>
        dispatch(changeMnemonicPassword({ currentPassword, newPassword }))
      );
      toast({ description: "Password updated", status: "success" });
      onClose();
    });
  };

  const form = useAppForm({
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      newPasswordConfirmation: "",
    } as ChangePasswordFormValues,
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  const validateNewPassword = ({ value }: { value: string }): PasswordFieldError | undefined =>
    validateStrongPassword(value, {
      required: "New password is required",
      validate: val =>
        form.getFieldValue("currentPassword") !== val || "Cannot be the same as old password",
    });

  const validateConfirmation = ({ value }: { value: string }): string | undefined =>
    validatePassword(value, {
      required: "Confirmation is required",
      validate: val =>
        form.getFieldValue("newPassword") === val || "Your new passwords do not match",
    });

  return (
    <form.AppForm>
      <ModalContent background={colors.gray[700]} data-testid="change-password-modal">
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalCloseButton />

          <ModalHeader textAlign="center">
            <Heading>Change Password</Heading>
          </ModalHeader>
          <ModalBody>
            <form.AppField
              name="currentPassword"
              validators={{
                onMount: validateCurrentPassword,
                onChange: validateCurrentPassword,
              }}
            >
              {() => (
                <PasswordField
                  check={currentPasswordCheck}
                  controlProps={{ marginTop: "32px" }}
                  data-testid="current-password"
                  label="Current Password"
                  placeholder="Enter your current password"
                />
              )}
            </form.AppField>

            <form.AppField
              name="newPassword"
              validators={{
                onChangeListenTo: ["currentPassword"],
                onMount: validateNewPassword,
                onChange: validateNewPassword,
              }}
            >
              {() => (
                <FormFieldControl marginY={6}>
                  <PasswordInput
                    data-testid="new-password"
                    isStrengthCheckEnabled
                    label="New Password"
                    placeholder="Enter new password"
                  />
                  <FieldErrorMessage data-testid="new-password-error" />
                </FormFieldControl>
              )}
            </form.AppField>

            <form.AppField
              name="newPasswordConfirmation"
              validators={{
                onChangeListenTo: ["newPassword"],
                onMount: validateConfirmation,
                onChange: validateConfirmation,
              }}
            >
              {() => (
                <FormFieldControl marginTop={3}>
                  <PasswordInput
                    data-testid="new-password-confirmation"
                    label="Confirm New Password"
                    placeholder="Confirm new password"
                  />
                  <FieldErrorMessage data-testid="new-password-confirmation-error" />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>
          <ModalFooter>
            <FormSubmitButton width="100%" isLoading={isLoading} size="lg">
              Update Password
            </FormSubmitButton>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
