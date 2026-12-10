import {
  FormFieldError,
  FormSubmitButton,
  useAppForm,
  useDynamicModalContext,
} from "@maroni/components";
import {
  FormLabel,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
import { type Account } from "@maroni/core";
import { renameAccount, useAppDispatch, useValidateName } from "@maroni/state";
import { type FC } from "react";

import { FormFieldControl, FormTextInput } from "../FormFields";
import { FormPageHeader } from "../SendFlow/FormPageHeader";

export const RenameAccountModal: FC<{
  account: Account;
}> = ({ account }) => {
  const dispatch = useAppDispatch();
  const { onClose } = useDynamicModalContext();
  const validateName = useValidateName(account.label);

  const validateAccountName = ({ value }: { value: string }): string | undefined => {
    if (value.length === 0) {
      return "Name is required";
    }
    const result = validateName(value);
    return result === true ? undefined : result;
  };

  const form = useAppForm({
    defaultValues: { name: account.label },
    onSubmit: ({ value }) => {
      dispatch(renameAccount(account, value.name.trim()));
      onClose();
      form.reset();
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
          <FormPageHeader subTitle="Edit your account name here." title="Edit Name" />
          <ModalCloseButton />
          <ModalBody>
            <form.AppField
              name="name"
              validators={{
                onMount: validateAccountName,
                onChange: validateAccountName,
              }}
            >
              {() => (
                <FormFieldControl marginY="20px">
                  <FormLabel>Account name</FormLabel>
                  <FormTextInput placeholder="Enter contact's name" type="text" />
                  <FormFieldError data-testid="name-error" />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>

          <ModalFooter>
            <FormSubmitButton width="100%" marginBottom="8px" size="lg">
              Save
            </FormSubmitButton>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
