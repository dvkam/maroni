import { useAppForm } from "@maroni/components";
import {
  FormLabel,
  InputGroup,
  InputRightElement,
  ModalBody,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
import { type TezTransfer } from "@maroni/core";
import { type RawPkh, TEZ, TEZ_DECIMALS, parsePkh, tezToMutez } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { KnownAccountsAutocomplete, OwnedAccountsAutocomplete } from "../../AddressAutocomplete";
import {
  FieldErrorMessage,
  FormFieldControl,
  FormTextInput,
  validateAddress,
} from "../../FormFields";
import { FormPageHeader } from "../FormPageHeader";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import {
  type FormPageProps,
  FormSubmitButtons,
  formDefaultValues,
  getSmallestUnit,
  makeValidateDecimals,
} from "../utils";

export type FormValues = {
  sender: RawPkh;
  recipient: RawPkh;
  prettyAmount: string;
};

const validateTezDecimals = makeValidateDecimals(TEZ_DECIMALS);

const validateAmount = ({ value }: { value: string }): string | undefined => {
  if (value.length === 0) {
    return "Amount is required";
  }
  const result = validateTezDecimals(value);
  return result === true ? undefined : result;
};

export const FormPage = ({
  showPreview = true,
  ...props
}: FormPageProps<FormValues> & { showPreview?: boolean }) => {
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
      recipient: defaults.recipient ?? "",
      prettyAmount: defaults.prettyAmount ?? "",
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
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit("single");
          }}
        >
          <FormPageHeader />
          <ModalBody>
            <form.AppField
              name="prettyAmount"
              validators={{
                onMount: validateAmount,
                onChange: validateAmount,
              }}
            >
              {() => (
                <FormFieldControl>
                  <FormLabel>Amount</FormLabel>

                  <InputGroup>
                    <FormTextInput
                      isDisabled={isLoading}
                      placeholder="0.000000"
                      step={getSmallestUnit(TEZ_DECIMALS)}
                      type="number"
                    />
                    <InputRightElement>{TEZ}</InputRightElement>
                  </InputGroup>
                  <FieldErrorMessage data-testid="amount-error" />
                </FormFieldControl>
              )}
            </form.AppField>

            <form.AppField
              name="sender"
              validators={{
                onMount: ({ value }) => validateAddress(value),
                onChange: ({ value }) => validateAddress(value),
              }}
            >
              {() => (
                <FormFieldControl marginTop="24px">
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
              name="recipient"
              validators={{
                onMount: ({ value }) => validateAddress(value),
                onChange: ({ value }) => validateAddress(value),
              }}
            >
              {() => (
                <FormFieldControl marginTop="24px">
                  <KnownAccountsAutocomplete allowUnknown label="To" />
                  <FieldErrorMessage data-testid="recipient-error" />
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
                  showPreview={showPreview}
                />
              )}
            </form.Subscribe>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};

const toOperation = (formValues: FormValues): TezTransfer => ({
  type: "tez",
  amount: tezToMutez(formValues.prettyAmount).toFixed(),
  recipient: parsePkh(formValues.recipient),
});
