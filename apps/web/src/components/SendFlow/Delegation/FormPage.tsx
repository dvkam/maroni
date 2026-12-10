import {
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useAppForm } from "@maroni/components";
import { type Delegation } from "@maroni/core";
import { type RawPkh, parseImplicitPkh, parsePkh } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { BakersAutocomplete, OwnedAccountsAutocomplete } from "../../AddressAutocomplete";
import { FormFieldControl } from "../../form/FormFieldControl";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import { type FormPageProps, FormSubmitButton, formDefaultValues } from "../utils";

export type FormValues = {
  sender: RawPkh;
  baker: RawPkh;
};

export const FormPage = (props: FormPageProps<FormValues>) => {
  const baker = props.form?.baker;

  const openSignPage = useOpenSignPageFormAction({
    SignPage,
    signPageExtraData: undefined,
    FormPage,
    defaultFormPageProps: props,
    toOperation,
  });

  const addToBatch = useAddToBatchFormAction(toOperation);

  const {
    onFormSubmitActionHandlers: [onSingleSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage, addToBatch]);

  const form = useAppForm({
    defaultValues: {
      sender: "",
      baker: "",
      ...formDefaultValues(props),
    } as FormValues,
    onSubmit: async ({ value }) => {
      await onSingleSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <ModalContent>
        <form
          data-testid="delegate-form"
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalHeader>
            <Text fontWeight="600" size="2xl">
              {baker ? "Change baker" : "Delegate"}
            </Text>
            <ModalCloseButton />
          </ModalHeader>

          <ModalBody>
            <FormFieldControl errorTestId="from-error" name="sender">
              <OwnedAccountsAutocomplete
                allowUnknown={false}
                inputName="sender"
                isDisabled={!!props.sender}
                label="From"
              />
            </FormFieldControl>

            <FormFieldControl marginTop="24px" data-testid="baker" name="baker">
              <BakersAutocomplete allowUnknown inputName="baker" label="Baker" />
            </FormFieldControl>
          </ModalBody>
          <ModalFooter>
            <FormSubmitButton isLoading={isLoading} />
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};

const toOperation = (formValues: FormValues): Delegation => ({
  type: "delegation",
  sender: parsePkh(formValues.sender),
  recipient: parseImplicitPkh(formValues.baker),
});
