import { FormSubmitButton, useAppForm, useDynamicModalContext } from "@maroni/components";
import {
  Box,
  FormLabel,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@maroni/components/ui";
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
import { type FC, useEffect, useEffectEvent, useRef } from "react";

import { FieldErrorMessage, FormFieldControl, FormTextInput } from "./FormFields";

/**
 * Modal used for both adding new contacts & editing existing contacts.
 *
 * Contact is checked for having unique name & pkh (among all accounts & other contacts) before being added.
 *
 * @param contact - optional / partial data for creating new contact, or full data for editing existing contact.
 */
export const UpsertContactModal: FC<{
  contact?: Contact;
}> = ({ contact }) => {
  const { handleAsyncAction } = useAsyncActionHandler();
  const dispatch = useAppDispatch();
  const { isOpen, onClose } = useDynamicModalContext();
  const availableNetworks = useAvailableNetworks();

  // When editing existing contact, its name & pkh are known and provided to the modal.
  const isEdit = !!(contact?.pkh && contact.name);

  const validatePkh = useValidateNewContactPkh();
  const validateName = useValidateName(contact?.name);

  const validateContactName = ({ value }: { value: string }): string | undefined => {
    if (value.length === 0) {
      return "Name is required";
    }
    const result = validateName(value);
    return result === true ? undefined : result;
  };

  const validateContactPkh = ({ value }: { value: string }): string | undefined => {
    if (value.length === 0) {
      return "Address is required";
    }
    if (isEdit) {
      return undefined;
    }
    const result = validatePkh(value);
    return result === true ? undefined : result;
  };

  const onSubmitContact = async (newContact: Contact) => {
    if (isEdit) {
      dispatch(contactsActions.rename({ name: newContact.name, pkh: contact.pkh }));
    } else if (isValidContractPkh(newContact.pkh)) {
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
    defaultValues: {
      name: contact?.name ?? "",
      pkh: contact?.pkh ?? "",
    } as Contact,
    onSubmit: ({ value }) => {
      void onSubmitContact({ name: value.name.trim(), pkh: value.pkh });
    },
  });

  const prevIsOpenRef = useRef(isOpen);
  const prevContactRef = useRef(contact);
  const resetToContact = useEffectEvent((nextContact?: Contact) => {
    form.reset({
      name: nextContact?.name ?? "",
      pkh: nextContact?.pkh ?? "",
    });
    void form.validateAllFields("mount");
  });

  useEffect(() => {
    const opened = isOpen && !prevIsOpenRef.current;
    const contactChanged = contact !== prevContactRef.current;
    prevIsOpenRef.current = isOpen;
    prevContactRef.current = contact;
    // Refresh form with contact values when modal re-opens or contact changes
    if (isOpen && (opened || contactChanged)) {
      resetToContact(contact);
    }
  }, [isOpen, contact]);

  return (
    <form.AppForm>
      <ModalContent>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalHeader textAlign="center">{isEdit ? "Edit Contact" : "Add Contact"}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <form.AppField
              name="name"
              validators={{
                onMount: validateContactName,
                onChange: validateContactName,
              }}
            >
              {() => (
                <FormFieldControl marginY={5}>
                  <FormLabel>Name</FormLabel>
                  <FormTextInput placeholder="Enter contact's name" type="text" />
                  <FieldErrorMessage data-testid="name-error" />
                </FormFieldControl>
              )}
            </form.AppField>

            <form.AppField
              name="pkh"
              validators={{
                onMount: validateContactPkh,
                onChange: validateContactPkh,
              }}
            >
              {() => (
                <FormFieldControl marginY={5}>
                  <FormLabel>Address</FormLabel>
                  <FormTextInput
                    disabled={isEdit}
                    placeholder="Enter contact's tz address"
                    type="text"
                    {...(isEdit ? { variant: "filled" } : {})}
                  />
                  <FieldErrorMessage data-testid="address-error" />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>

          <ModalFooter padding="16px 0 0 0">
            <Box width="100%">
              <FormSubmitButton
                width="100%"
                marginBottom={2}
                data-testid="confirmation-button"
                size="lg"
              >
                {isEdit ? "Update" : "Add to Address Book"}
              </FormSubmitButton>
            </Box>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
