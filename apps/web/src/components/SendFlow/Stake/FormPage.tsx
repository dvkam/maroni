import {
  Center,
  FormLabel,
  Heading,
  Input,
  InputGroup,
  InputRightElement,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@maroni/components/ui";
import { type AnyFieldApi, useAppForm, useFormSelector } from "@maroni/components";
import { type Stake } from "@maroni/core";
import { type RawPkh, TEZ, TEZ_DECIMALS, parsePkh, tezToMutez } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { AddressTile } from "../../AddressTile/AddressTile";
import { FormFieldControl } from "../../form/FormFieldControl";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import {
  type FormPageProps,
  FormSubmitButton,
  formDefaultValues,
  getSmallestUnit,
  makeValidateDecimals,
} from "../utils";

type FormValues = {
  sender: RawPkh;
  prettyAmount: string;
};

const StakeAmountField = ({ field, isLoading }: { field: AnyFieldApi; isLoading: boolean }) => {
  const raw = useFormSelector(field.store, state => state.value);
  const value = typeof raw === "string" ? raw : "";

  return (
    <FormFieldControl marginTop="24px" errorTestId="amount-error" name="prettyAmount">
      <FormLabel>Enter amount</FormLabel>
      <InputGroup>
        <Input
          isDisabled={isLoading}
          name={field.name}
          onBlur={field.handleBlur}
          onChange={event => field.handleChange(event.target.value)}
          placeholder="0.000000"
          step={getSmallestUnit(TEZ_DECIMALS)}
          type="number"
          value={value}
        />
        <InputRightElement>{TEZ}</InputRightElement>
      </InputGroup>
    </FormFieldControl>
  );
};

const validateStakeAmount = ({ value }: { value: string }) => {
  if (!value) {
    return "Amount is required";
  }
  const decimalCheck = makeValidateDecimals(TEZ_DECIMALS)(value);
  return typeof decimalCheck === "string" ? decimalCheck : undefined;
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
    onFormSubmitActionHandlers: [onSingleSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage, addToBatch]);

  const form = useAppForm({
    defaultValues: {
      sender: "",
      prettyAmount: "",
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
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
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

            <form.Field
              name="prettyAmount"
              validators={{
                onMount: validateStakeAmount,
                onChange: validateStakeAmount,
              }}
            >
              {field => <StakeAmountField field={field} isLoading={isLoading} />}
            </form.Field>
          </ModalBody>
          <ModalFooter>
            <FormSubmitButton isLoading={isLoading} />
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
