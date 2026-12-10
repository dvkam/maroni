import {
  FormControl,
  FormLabel,
  ModalBody,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
import { useAppForm } from "@maroni/components";
import { type Undelegation } from "@maroni/core";
import { type RawPkh, parsePkh } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { OwnedAccountsAutocomplete } from "../../AddressAutocomplete";
import { AddressTile } from "../../AddressTile/AddressTile";
import { FormPageHeader } from "../FormPageHeader";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import { type FormPagePropsWithSender, FormSubmitButton, formDefaultValues } from "../utils";

export type FormValues = {
  sender: RawPkh;
  baker: RawPkh;
};

export const FormPage = (props: FormPagePropsWithSender<FormValues>) => {
  const { sender } = props;
  // it must always be passed in from the parent component
  const baker = props.form?.baker;

  const openSignPage = useOpenSignPageFormAction({
    SignPage,
    signPageExtraData: undefined,
    FormPage,
    defaultFormPageProps: { sender },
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
      ...formDefaultValues({ sender }),
    } as FormValues,
    onSubmit: async ({ value }) => {
      await onSingleSubmit(value);
    },
  });

  return (
    <form.AppForm>
      <ModalContent>
        <form
          data-testid="undelegate-form"
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FormPageHeader
            subTitle="Select preview to end delegation or insert this transaction into a batch."
            title="End delegation"
          />

          <ModalBody>
            <FormControl>
              <OwnedAccountsAutocomplete
                allowUnknown={false}
                inputName="sender"
                isDisabled
                label="From"
              />
            </FormControl>
            <FormLabel marginTop="24px">Baker</FormLabel>
            {baker && <AddressTile address={parsePkh(baker)} />}
          </ModalBody>
          <ModalFooter>
            <FormSubmitButton isLoading={isLoading} />
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};

const toOperation = (formValues: FormValues): Undelegation => ({
  type: "undelegation",
  sender: parsePkh(formValues.sender),
});
