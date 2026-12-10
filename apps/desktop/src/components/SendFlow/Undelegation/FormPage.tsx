import { useAppForm } from "@maroni/components";
import {
  FormControl,
  FormLabel,
  ModalBody,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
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
import { type FormPagePropsWithSender, FormSubmitButtons, formDefaultValues } from "../utils";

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
    onFormSubmitActionHandlers: [onSingleSubmit, onBatchSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage, addToBatch]);

  const defaults: Partial<FormValues> = formDefaultValues({ sender });

  const form = useAppForm({
    defaultValues: {
      sender: defaults.sender ?? "",
      baker: baker ?? "",
    } as FormValues,
    onSubmitMeta: "single" as "single" | "batch",
    onSubmit: async ({ value, meta }) => {
      if (meta === "batch") {
        await onBatchSubmit(value);
      } else {
        await onSingleSubmit(value);
      }
    },
  });

  return (
    <form.AppForm>
      <ModalContent>
        <form
          data-testid="undelegate-form"
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit("single");
          }}
        >
          <FormPageHeader
            subTitle="Select preview to end delegation or insert this transaction into a Batch."
            title="End Delegation"
          />

          <ModalBody>
            <form.AppField name="sender">
              {() => (
                <FormControl>
                  <OwnedAccountsAutocomplete allowUnknown={false} isDisabled label="From" />
                </FormControl>
              )}
            </form.AppField>
            <FormLabel marginTop="24px">Baker</FormLabel>
            {baker && <AddressTile address={parsePkh(baker)} />}
          </ModalBody>
          <ModalFooter>
            <FormSubmitButtons
              isLoading={isLoading}
              isValid
              onAddToBatch={() => form.handleSubmit("batch")}
              onSingleSubmit={() => form.handleSubmit("single")}
            />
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
