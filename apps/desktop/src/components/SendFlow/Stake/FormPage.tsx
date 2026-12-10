import { useAppForm } from "@maroni/components";
import {
  Center,
  FormLabel,
  Heading,
  InputGroup,
  InputRightElement,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@maroni/components/ui";
import { type Stake } from "@maroni/core";
import { type RawPkh, TEZ, TEZ_DECIMALS, parsePkh, tezToMutez } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { AddressTile } from "../../AddressTile/AddressTile";
import { FieldErrorMessage, FormFieldControl, FormTextInput } from "../../FormFields";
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

type FormValues = {
  sender: RawPkh;
  prettyAmount: string;
};

// TODO: test
export const FormPage = (props: FormPageProps<FormValues>) => {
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

  const validateAmount = ({ value }: { value: string }): string | undefined => {
    if (value.length === 0) {
      return "Amount is required";
    }
    const result = makeValidateDecimals(TEZ_DECIMALS)(value);
    return result === true ? undefined : result;
  };

  return (
    <form.AppForm>
      <ModalContent>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit("single");
          }}
        >
          <ModalHeader marginBottom="32px">
            <Center>
              <Heading>Select amount</Heading>
            </Center>
            <ModalCloseButton />
          </ModalHeader>
          <ModalBody>
            <FormLabel>From</FormLabel>
            <AddressTile address={props.sender!.address} />

            <form.AppField
              name="prettyAmount"
              validators={{
                onMount: validateAmount,
                onChange: validateAmount,
              }}
            >
              {() => (
                <FormFieldControl marginTop="24px">
                  <FormLabel>Enter Amount</FormLabel>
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

const toOperation = (formValues: FormValues): Stake => ({
  type: "stake",
  amount: tezToMutez(formValues.prettyAmount).toFixed(),
  sender: parsePkh(formValues.sender),
});
