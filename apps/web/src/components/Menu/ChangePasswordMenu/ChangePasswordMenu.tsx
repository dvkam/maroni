import { Divider, VStack } from "@maroni/components/ui";
import { useAppForm } from "@maroni/components";
import {
  accountsActions,
  changeMnemonicPassword,
  useAppDispatch,
  useAppSelector,
  useAsyncActionHandler,
  usePasswordCheck,
} from "@maroni/state";
import { useCustomToast } from "@maroni/utils";

import { PasswordInput } from "../../PasswordInput";
import { DrawerContentWrapper } from "../DrawerContentWrapper";

type ChangePasswordMenuValues = {
  currentPassword: string;
  newPassword: string;
  newPasswordConfirmation: string;
};

export const ChangePasswordMenu = () => {
  const toast = useCustomToast();
  const dispatch = useAppDispatch();
  const accounts = useAppSelector(state => state.accounts);
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  const currentPasswordCheck = usePasswordCheck();

  const onSubmit = ({ currentPassword, newPassword }: ChangePasswordMenuValues) =>
    handleAsyncAction(async () => {
      await currentPasswordCheck.run(async () =>
        dispatch(changeMnemonicPassword({ currentPassword, newPassword }))
      );

      if (accounts.password) {
        dispatch(accountsActions.setPassword(newPassword));
      }

      toast({ description: "Password updated", status: "success" });
      form.reset();
      // reset() drops the errors the fields reported on mount, which would leave the
      // button enabled on an empty form.
      void form.validateAllFields("mount");
    });

  const form = useAppForm({
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      newPasswordConfirmation: "",
    },
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <DrawerContentWrapper title="Change password">
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <VStack gap="30px" marginTop="40px" spacing="0">
            <PasswordInput
              check={currentPasswordCheck}
              data-testid="current-password"
              inputName="currentPassword"
              label="Current password"
              placeholder="Your password"
              required="Current password is required"
            />
            <Divider />
            <PasswordInput
              data-testid="new-password"
              inputName="newPassword"
              isStrengthCheckEnabled
              label="New password"
              listenTo={["currentPassword"]}
              placeholder="New password"
              required="New password is required"
              validate={(val: string) =>
                form.getFieldValue("currentPassword") !== val ||
                "Cannot be the same as old password"
              }
            />
            <PasswordInput
              data-testid="new-password-confirmation"
              inputName="newPasswordConfirmation"
              label="Confirm password"
              listenTo={["newPassword"]}
              placeholder="Confirm new password"
              required="Confirmation is required"
              validate={(val: string) =>
                form.getFieldValue("newPassword") === val || "Your new passwords do not match"
              }
            />
          </VStack>
          <form.FormSubmitButton
            width="full"
            marginTop="30px"
            isLoading={isLoading}
            size="lg"
            variant="primary"
          >
            Update password
          </form.FormSubmitButton>
        </form>
      </DrawerContentWrapper>
    </form.AppForm>
  );
};
