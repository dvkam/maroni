import {
  FormLabel,
  Heading,
  Input,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@maroni/components/ui";
import { useAppForm, useDynamicModalContext } from "@maroni/components";
import { type Contact } from "@maroni/core";
import { getNetworksForContracts } from "@maroni/multisig";
import {
  contactsActions,
  useAppDispatch,
  useAsyncActionHandler,
  useAvailableNetworks,
  useValidateName,
  useValidateNewContactPkh,
} from "@maroni/state";
import { isValidContractPkh } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { type FC } from "react";

import { ModalCloseButton } from "../CloseButton";
import { FormFieldControl } from "../form/FormFieldControl";

export const AddContactModal: FC<{
  pkh: string;
}> = ({ pkh }) => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const dispatch = useAppDispatch();
  const { onClose } = useDynamicModalContext();
  const availableNetworks = useAvailableNetworks();
  const validatePkh = useValidateNewContactPkh();
  const validateName = useValidateName();

  const onSubmitContact = async (newContact: Contact) => {
    if (isValidContractPkh(newContact.pkh)) {
      await handleAsyncAction(async () => {
        const contractsWithNetworks = await getNetworksForContracts(availableNetworks, [
          newContact.pkh,
        ]);
        if (!contractsWithNetworks.has(newContact.pkh)) {
          throw new CustomError(`Network not found for contract ${newContact.pkh}`);
        }
        dispatch(
          contactsActions.upsert({
            ...newContact,
            network: contractsWithNetworks.get(newContact.pkh),
          })
        );
      });
    } else {
      dispatch(contactsActions.upsert({ ...newContact, network: undefined }));
    }
    onClose();
    form.reset();
  };

  const form = useAppForm({
    defaultValues: { name: "", pkh },
    onSubmit: ({ value }) => {
      void onSubmitContact({ name: value.name.trim(), pkh: value.pkh });
    },
  });

  const validateContactName = ({ value }: { value: string }) => {
    if (!value) {
      return "Name is required";
    }
    const result = validateName(value);
    return typeof result === "string" ? result : undefined;
  };

  const validateContactPkh = ({ value }: { value: string }) => {
    if (!value) {
      return "Address is required";
    }
    const result = validatePkh(value);
    return typeof result === "string" ? result : undefined;
  };

  return (
    <ModalContent>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalHeader>
            <Heading size="xl">Add contact</Heading>
            <ModalCloseButton />
          </ModalHeader>
          <ModalBody gap="24px">
            <FormFieldControl errorTestId="name-error" name="name">
              <FormLabel>Name</FormLabel>
              <form.Field
                name="name"
                validators={{
                  onMount: validateContactName,
                  onChange: validateContactName,
                }}
              >
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="Enter contact's name"
                    type="text"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
            <FormFieldControl errorTestId="address-error" name="pkh">
              <FormLabel>Address</FormLabel>
              <form.Field
                name="pkh"
                validators={{
                  onMount: validateContactPkh,
                  onChange: validateContactPkh,
                }}
              >
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="Enter contact's tz address"
                    type="text"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
          </ModalBody>
          <ModalFooter>
            <form.FormSubmitButton
              width="100%"
              fontWeight="600"
              data-testid="confirmation-button"
              size="lg"
              variant="primary"
            >
              Add to address book
            </form.FormSubmitButton>
          </ModalFooter>
        </form>
      </form.AppForm>
    </ModalContent>
  );
};
