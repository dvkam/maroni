import { FormLabel, Input, VStack } from "@maroni/components/ui";
import { useAppForm, useDynamicDrawerContext } from "@maroni/components";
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

import { FormFieldControl } from "../../form/FormFieldControl";
import { DrawerContentWrapper } from "../DrawerContentWrapper";

/**
 * Modal used for both adding new contacts & editing existing contacts.
 *
 * Contact is checked for having unique name & pkh (among all accounts & other contacts) before being added.
 *
 * @param contact - optional / partial data for creating new contact, or full data for editing existing contact.
 */
export const EditContactMenu: FC<{
  contact?: Contact;
}> = ({ contact }) => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const dispatch = useAppDispatch();
  const { goBack } = useDynamicDrawerContext();
  const availableNetworks = useAvailableNetworks();

  // When editing existing contact, its name & pkh are known and provided to the modal.
  const isEdit = !!(contact?.pkh && contact.name);

  const onSubmitContact = async (newContact: Contact) => {
    await handleAsyncAction(async () => {
      if (isEdit) {
        dispatch(contactsActions.rename({ name: newContact.name, pkh: contact.pkh }));
        goBack();
        return;
      }

      let network: string | undefined;

      if (isValidContractPkh(newContact.pkh)) {
        const contractsWithNetworks = await getNetworksForContracts(availableNetworks, [
          newContact.pkh,
        ]);

        network = contractsWithNetworks.get(newContact.pkh);

        if (!network) {
          throw new CustomError(`Network not found for contract ${newContact.pkh}`);
        }
      }

      dispatch(contactsActions.upsert({ ...newContact, network }));
      goBack();
    });
  };

  const validatePkh = useValidateNewContactPkh();
  const validateName = useValidateName(contact?.name);

  const form = useAppForm({
    defaultValues: {
      name: contact?.name ?? "",
      pkh: contact?.pkh ?? "",
    },
    onSubmit: async ({ value }) => {
      await onSubmitContact({ name: value.name.trim(), pkh: value.pkh });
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
    if (isEdit) {
      return undefined;
    }
    if (!value) {
      return "Address is required";
    }
    const result = validatePkh(value);
    return typeof result === "string" ? result : undefined;
  };

  return (
    <DrawerContentWrapper title={isEdit ? "Edit contact" : "Add contact"}>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <VStack gap="30px" marginTop="40px" spacing="0">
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
                    placeholder="Contact's name"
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
                    disabled={isEdit}
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="Contact's tz address"
                    type="text"
                    value={field.state.value}
                    {...(isEdit ? { variant: "filled" } : {})}
                  />
                )}
              </form.Field>
            </FormFieldControl>
          </VStack>
          <form.FormSubmitButton
            width="full"
            marginTop="30px"
            data-testid="confirmation-button"
            size="lg"
            variant="primary"
          >
            {isEdit ? "Update" : "Add to address book"}
          </form.FormSubmitButton>
        </form>
      </form.AppForm>
    </DrawerContentWrapper>
  );
};
