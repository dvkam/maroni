import {
  Button,
  Center,
  Heading,
  Icon,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useAppForm, useMultiFormStore } from "@maroni/components";
import { type BackupLoginAccount, type CheckPassword, usePasswordCheck } from "@maroni/state";

import { LockIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { LoginButton } from "../../views/SessionLogin/LoginButton";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";
import { PasswordInput } from "../PasswordInput";

type MasterPasswordModalProps = {
  /**
   * Runs what the password is for, without one for a social account. Its check of the password
   * goes through `checkPassword`, so that a wrong one is said at the field. The check lives here
   * because this modal replaces the one that opens it.
   */
  onSubmit: (password: string | undefined, checkPassword: CheckPassword) => Promise<void> | void;
  isLoading?: boolean;
  defaultAccount?: BackupLoginAccount | null;
};

type MasterPasswordFormValues = {
  password: string;
};

export const MasterPasswordModal = ({
  onSubmit,
  isLoading,
  defaultAccount,
}: MasterPasswordModalProps) => {
  const color = useColor();

  const multiForm = useMultiFormStore();
  const passwordCheck = usePasswordCheck();

  const form = useAppForm({
    defaultValues: multiForm.mergeDefaults<MasterPasswordFormValues>({
      password: "",
    }),
    onSubmit: async ({ value }) => {
      multiForm.commit(value);
      await onSubmit(value.password, passwordCheck.run);
    },
  });

  const handleSocialSubmit = async () => {
    await onSubmit(undefined, passwordCheck.run);
  };

  const getPasswordField = () => {
    if (defaultAccount?.type === "social") {
      return (
        <LoginButton
          idp={defaultAccount.idp}
          isLoading={Boolean(isLoading)}
          onSubmit={handleSocialSubmit}
          prefix="Confirm with"
        />
      );
    }

    return (
      <PasswordInput
        check={passwordCheck}
        data-testid="master-password"
        inputName="password"
        label="Password"
        placeholder="Enter your password"
      />
    );
  };

  return (
    <ModalContent data-testid="master-password-modal">
      <ModalHeader>
        <ModalBackButton />
        <ModalCloseButton />
        <Center flexDirection="column" gap="12px">
          <Icon as={LockIcon} boxSize="24px" marginBottom="4px" color={color("400")} />
          <Heading size="xl">Confirm password</Heading>
          <Text width="full" color={color("700")} fontWeight="400" textAlign="center" size="md">
            Enter your master password
          </Text>
        </Center>
      </ModalHeader>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalBody>{getPasswordField()}</ModalBody>
          {defaultAccount?.type !== "social" ? (
            <ModalFooter>
              <Button width="full" isLoading={Boolean(isLoading)} type="submit" variant="primary">
                Submit
              </Button>
            </ModalFooter>
          ) : null}
        </form>
      </form.AppForm>
    </ModalContent>
  );
};
