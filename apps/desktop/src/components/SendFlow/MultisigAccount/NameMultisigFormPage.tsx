import { FormSubmitButton, useAppForm, useDynamicModalContext } from "@maroni/components";
import { FormLabel, InputGroup, ModalBody, ModalContent, ModalFooter } from "@maroni/components/ui";
import {
  useGetMostFundedImplicitAccount,
  useImplicitAccounts,
  useValidateName,
} from "@maroni/state";

import { SelectApproversFormPage } from "./SelectApproversFormPage";
import { FieldErrorMessage, FormFieldControl, FormTextInput } from "../../FormFields";
import { FormPageHeader } from "../FormPageHeader";

type FormValues = {
  name: string;
};

export const NameMultisigFormPage = ({ name }: { name?: string }) => {
  const implicitAccounts = useImplicitAccounts();
  const getMostFundedImplicitAccount = useGetMostFundedImplicitAccount();

  const { openWith } = useDynamicModalContext();
  const openSelectApproversFormPage = ({ name }: FormValues) =>
    openWith(
      <SelectApproversFormPage
        form={{ name: name.trim() } as Parameters<typeof SelectApproversFormPage>[0]["form"]}
        goBack={() => openWith(<NameMultisigFormPage name={name} />)}
        sender={getMostFundedImplicitAccount(implicitAccounts)}
      />
    );

  const validateName = useValidateName();

  const validateNameField = ({ value }: { value: string }): string | undefined => {
    const result = validateName(value);
    return result === true ? undefined : result;
  };

  const form = useAppForm({
    defaultValues: { name: name || "" } as FormValues,
    onSubmit: async ({ value }) => {
      await openSelectApproversFormPage(value);
    },
  });

  return (
    <form.AppForm>
      <ModalContent>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FormPageHeader
            subTitle="Name your account. The account name will only appear in your local Maroni app."
            title="Account Name"
          />

          <ModalBody>
            <form.AppField
              name="name"
              validators={{
                onMount: validateNameField,
                onChange: validateNameField,
              }}
            >
              {() => (
                <FormFieldControl>
                  <FormLabel>Account Name</FormLabel>
                  <InputGroup>
                    <FormTextInput
                      data-testid="multisig-account-name"
                      placeholder="Account Name"
                      type="text"
                    />
                  </InputGroup>
                  <FieldErrorMessage data-testid="name-error" />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>

          <ModalFooter>
            <FormSubmitButton width="100%" size="lg">
              Continue
            </FormSubmitButton>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
