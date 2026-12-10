import { useAppForm } from "@maroni/components";
import {
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  Text,
} from "@maroni/components/ui";
import { type Delegation } from "@maroni/core";
import { type RawPkh, parseImplicitPkh, parsePkh } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { BakersAutocomplete, OwnedAccountsAutocomplete } from "../../AddressAutocomplete";
import { FieldErrorMessage, FormFieldControl, validateAddress } from "../../FormFields";
import { HeaderWrapper } from "../FormPageHeader";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import { type FormPageProps, FormSubmitButtons, formDefaultValues } from "../utils";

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
    onFormSubmitActionHandlers: [onSingleSubmit, onBatchSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage, addToBatch]);

  const defaults: Partial<FormValues> = formDefaultValues(props);

  const form = useAppForm({
    defaultValues: {
      sender: defaults.sender ?? "",
      baker: defaults.baker ?? "",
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
          data-testid="delegate-form"
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit("single");
          }}
        >
          <HeaderWrapper>
            <Text fontWeight="600" size="2xl">
              {baker ? "Change Baker" : "Delegate"}
            </Text>
            <ModalCloseButton />
          </HeaderWrapper>

          <ModalBody>
            <form.AppField
              name="sender"
              validators={{
                onMount: ({ value }) => validateAddress(value),
                onChange: ({ value }) => validateAddress(value),
              }}
            >
              {() => (
                <FormFieldControl>
                  <OwnedAccountsAutocomplete
                    allowUnknown={false}
                    isDisabled={!!props.sender}
                    label="From"
                  />
                  <FieldErrorMessage data-testid="from-error" />
                </FormFieldControl>
              )}
            </form.AppField>

            <form.AppField
              name="baker"
              validators={{
                onMount: ({ value }) => validateAddress(value),
                onChange: ({ value }) => validateAddress(value),
              }}
            >
              {() => (
                <FormFieldControl marginTop="24px" data-testid="baker">
                  <BakersAutocomplete allowUnknown label="Baker" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>
          </ModalBody>
          <ModalFooter>
            <form.Subscribe selector={state => state.canSubmit}>
              {canSubmit => (
                <FormSubmitButtons
                  isLoading={isLoading}
                  isValid={canSubmit}
                  onAddToBatch={() => form.handleSubmit("batch")}
                  onSingleSubmit={() => form.handleSubmit("single")}
                />
              )}
            </form.Subscribe>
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
