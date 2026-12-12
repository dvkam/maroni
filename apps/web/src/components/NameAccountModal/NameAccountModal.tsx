import {
  Center,
  FormLabel,
  Heading,
  Icon,
  Input,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { type Curves } from "@taquito/signer";
import { useAppForm, useMultiFormStore } from "@maroni/components";
import { defaultDerivationPathTemplate } from "@maroni/tezos";

import { UserIcon } from "../../assets/icons";
import { useColor } from "../../styles/useColor";
import { ModalBackButton } from "../BackButton";
import { ModalCloseButton } from "../CloseButton";
import { FormFieldControl } from "../form/FormFieldControl";
import { AdvancedAccountSettings } from "../Onboarding/AdvancedAccountSettings";

type NameAccountModalProps = {
  title?: string;
  subtitle?: string;
  onSubmit: (values: { accountName: string; derivationPath?: string; curve?: Curves }) => void;
  withAdvancedSettings?: boolean;
  buttonLabel?: string;
};

type NameAccountFormValues = {
  accountName: string;
  derivationPath?: string;
  curve?: Curves;
};

export const NameAccountModal = ({
  title = "Name your account",
  subtitle,
  onSubmit,
  withAdvancedSettings = false,
  buttonLabel = "Continue",
}: NameAccountModalProps) => {
  const color = useColor();

  const multiForm = useMultiFormStore();

  const form = useAppForm({
    defaultValues: multiForm.mergeDefaults<NameAccountFormValues>({
      accountName: "",
      ...(withAdvancedSettings && {
        derivationPath: defaultDerivationPathTemplate,
        curve: "ed25519",
      }),
    }),
    onSubmit: ({ value }) => {
      multiForm.commit(value);
      onSubmit(value);
    },
  });

  const validateAccountName = ({ value }: { value: string }) =>
    value.length > 28 ? "Maximum length is 28 characters" : undefined;

  return (
    <ModalContent data-testid="name-account-modal">
      <ModalHeader>
        <ModalBackButton />
        <ModalCloseButton />
        <Center flexDirection="column" gap="12px">
          <Icon as={UserIcon} boxSize="24px" marginBottom="4px" color={color("400")} />
          <Heading size="xl">{title}</Heading>
          {subtitle && (
            <Text
              width="full"
              maxWidth="340px"
              color={color("700")}
              fontWeight="400"
              textAlign="center"
              whiteSpace="pre-wrap"
              size="md"
            >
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
          style={{ width: "100%" }}
        >
          <ModalBody gap="30px">
            <FormFieldControl errorTestId="name-error" name="accountName">
              <FormLabel>Account name (optional)</FormLabel>
              <form.Field
                name="accountName"
                validators={{
                  onMount: validateAccountName,
                  onChange: validateAccountName,
                }}
              >
                {field => (
                  <Input
                    data-testid="accountName"
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="Enter account name"
                    type="text"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
            {withAdvancedSettings && <AdvancedAccountSettings />}
          </ModalBody>
          <ModalFooter>
            <form.FormSubmitButton width="full" variant="primary">
              {buttonLabel}
            </form.FormSubmitButton>
          </ModalFooter>
        </form>
      </form.AppForm>
    </ModalContent>
  );
};
