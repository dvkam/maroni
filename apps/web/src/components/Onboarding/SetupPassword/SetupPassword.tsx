import {
  Center,
  Flex,
  Heading,
  Icon,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import {
  FormSubmitButton,
  useAppForm,
  useDynamicModalContext,
  useMultiFormStore,
} from "@maroni/components";
import { useIsPasswordSet, usePasswordCheck } from "@maroni/state";
import { defaultDerivationPathTemplate } from "@maroni/tezos";

import { type FormFields, type Mode } from "./types";
import { LockIcon, UserIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { ModalBackButton } from "../../BackButton";
import { ModalCloseButton } from "../../CloseButton";
import { PasswordInput } from "../../PasswordInput";
import { AdvancedAccountSettings } from "../AdvancedAccountSettings";
import { useGetSetupPasswordSubmitHandler } from "./useGetSetupPasswordSubmitHandler";

type SetupPasswordProps = {
  mode: Mode;
};

const getModeConfig = (mode: Mode) => {
  switch (mode) {
    case "verification":
      return {
        icon: LockIcon,
        title: "Confirm password",
        buttonLabel: "Confirm",
        subtitle: "Confirm the password to secure your wallet and verification process.",
      };
    case "new_mnemonic":
      return {
        icon: UserIcon,
        title: "Create password",
        buttonLabel: "Create account",
        subtitle:
          "Set a password to unlock your wallet.\n Make sure to store your password safely.",
      };
    case "mnemonic":
    case "secret_key":
      return {
        icon: LockIcon,
        title: "Almost there",
        buttonLabel: "Import wallet",
      };
    case "add_account":
      return {
        icon: LockIcon,
        title: "Confirm password",
        buttonLabel: "Add account",
        subtitle: "Confirm the password to add your account.",
      };
  }
};

export const SetupPassword = ({ mode }: SetupPasswordProps) => {
  const color = useColor();
  const { onSubmit, isLoading } = useGetSetupPasswordSubmitHandler(mode);
  const isPasswordSet = useIsPasswordSet();
  const passwordCheck = usePasswordCheck();
  const { allFormValues } = useDynamicModalContext();
  const draft = useMultiFormStore();

  const form = useAppForm({
    defaultValues: draft.mergeDefaults<FormFields>({
      password: "",
      passwordConfirmation: "",
      derivationPath:
        (allFormValues.current["derivationPath"] as string | undefined) ||
        defaultDerivationPathTemplate,
      curve: (allFormValues.current["curve"] as FormFields["curve"] | undefined) || "ed25519",
    }),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await onSubmit(value, passwordCheck.run);
    },
  });

  const { title, subtitle, buttonLabel, icon } = getModeConfig(mode);

  const isAdvancedAccountSettingsVisible = mode === "mnemonic" || mode === "new_mnemonic";

  return (
    <ModalContent>
      <ModalHeader>
        <ModalBackButton />
        <ModalCloseButton />
        <Center flexDirection="column" gap="12px" whiteSpace="break-spaces">
          <Icon as={icon} width="24px" height="24px" color={color("400")} />
          <Heading marginTop="4px" size="xl">
            {title}
          </Heading>
          {subtitle && (
            <Text width="full" color={color("700")} fontWeight="400" textAlign="center" size="md">
              {subtitle}
            </Text>
          )}
        </Center>
      </ModalHeader>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalBody>
            <Flex flexDirection="column" gap="24px">
              <PasswordInput
                check={passwordCheck}
                inputName="password"
                isStrengthCheckEnabled={!isPasswordSet}
                label={isPasswordSet ? "Password" : "Set password"}
                required="Password is required"
              />
              {!isPasswordSet && (
                <PasswordInput
                  inputName="passwordConfirmation"
                  label="Confirm password"
                  listenTo={["password"]}
                  required="Password confirmation is required"
                  validate={value =>
                    value === form.store.state.values.password || "Passwords do not match"
                  }
                />
              )}

              {isAdvancedAccountSettingsVisible && <AdvancedAccountSettings />}
            </Flex>
          </ModalBody>
          <ModalFooter>
            <FormSubmitButton width="full" isLoading={isLoading} variant="primary">
              {buttonLabel}
            </FormSubmitButton>
          </ModalFooter>
        </form>
      </form.AppForm>
    </ModalContent>
  );
};
