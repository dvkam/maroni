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
import { type Unstake } from "@maroni/core";
import { type RawPkh, TEZ, TEZ_DECIMALS, parsePkh, tezToMutez } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { SignPage } from "./SignPage";
import { TezTile } from "../../AssetTiles/TezTile";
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

const UnstakeAmountField = ({ field, isLoading }: { field: AnyFieldApi; isLoading: boolean }) => {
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

// TODO: test
export const FormPage = (props: FormPageProps<FormValues> & { stakedBalance: number }) => {
  const stakedBalance = props.stakedBalance;

  const openSignPage = useOpenSignPageFormAction({
    SignPage,
    signPageExtraData: { stakedBalance },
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

  const validateUnstakeAmount = ({ value }: { value: string }) => {
    if (!value) {
      return "Amount is required";
    }
    if (tezToMutez(value).gt(BigNumber(stakedBalance))) {
      return "Amount must be less than or equal to the staked balance";
    }
    const decimalCheck = makeValidateDecimals(TEZ_DECIMALS)(value);
    return typeof decimalCheck === "string" ? decimalCheck : undefined;
  };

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
            <FormLabel>Stake amount</FormLabel>
            <TezTile mutezAmount={stakedBalance} />

            <form.Field
              name="prettyAmount"
              validators={{
                onMount: validateUnstakeAmount,
                onChange: validateUnstakeAmount,
              }}
            >
              {field => <UnstakeAmountField field={field} isLoading={isLoading} />}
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

const toOperation = (formValues: FormValues): Unstake => ({
  type: "unstake",
  amount: tezToMutez(formValues.prettyAmount).toFixed(),
  sender: parsePkh(formValues.sender),
});
