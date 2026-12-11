import {
  FormControl,
  FormLabel,
  Input,
  InputGroup,
  InputRightElement,
  ModalBody,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
import { type AnyFieldApi, useAppForm, useFormSelector } from "@maroni/components";
import { type TezTransfer } from "@maroni/core";
import { useGetAccountBalanceDetails } from "@maroni/state";
import { type RawPkh, TEZ, TEZ_DECIMALS, parsePkh, tezToMutez } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import { useColor } from "../../../styles/useColor";
import { KnownAccountsAutocomplete } from "../../AddressAutocomplete";
import { AddressTile } from "../../AddressTile";
import { FormFieldControl } from "../../form/FormFieldControl";
import { FormPageHeader } from "../FormPageHeader";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import {
  AddToBatchButton,
  type FormPageProps,
  FormSubmitButton,
  type SendSubmitMeta,
  formDefaultValues,
  getSmallestUnit,
  makeValidateDecimals,
} from "../utils";

export type FormValues = {
  sender: RawPkh;
  recipient: RawPkh;
  prettyAmount: string;
};

const AmountField = ({ field, isLoading }: { field: AnyFieldApi; isLoading: boolean }) => {
  const color = useColor();
  const raw = useFormSelector(field.store, state => state.value);
  const value = typeof raw === "string" ? raw : "";

  return (
    <FormFieldControl errorTestId="amount-error" name="prettyAmount">
      <FormLabel>Amount</FormLabel>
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
        <InputRightElement marginRight="16px" color={color("400")} fontSize="16px">
          {TEZ}
        </InputRightElement>
      </InputGroup>
    </FormFieldControl>
  );
};

export const FormPage = ({ ...props }: FormPageProps<FormValues>) => {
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

  const form = useAppForm({
    defaultValues: {
      sender: "",
      recipient: "",
      prettyAmount: "",
      ...formDefaultValues(props),
    } as FormValues,
    onSubmitMeta: "preview" as SendSubmitMeta,
    onSubmit: async ({ value, meta }) => {
      await (meta === "batch" ? onBatchSubmit(value) : onSingleSubmit(value));
    },
  });

  const { spendableBalance } = useGetAccountBalanceDetails(props.sender?.address.pkh ?? "");

  const validateAmount = ({ value }: { value: string }) => {
    if (!value) {
      return "Amount is required";
    }
    const validationMessage = makeValidateDecimals(TEZ_DECIMALS)(value);

    if (typeof validationMessage === "string") {
      return validationMessage;
    }

    const amountToSend = tezToMutez(value);

    if (amountToSend.gt(spendableBalance)) {
      return "Insufficient funds";
    }

    return undefined;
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
          <FormPageHeader />
          <ModalBody gap="24px">
            {props.sender && (
              <FormControl data-testid="available-balance">
                <FormLabel>From</FormLabel>
                <AddressTile address={props.sender.address} hideBalance={false} />
              </FormControl>
            )}
            <form.Field
              name="prettyAmount"
              validators={{
                onMount: validateAmount,
                onChange: validateAmount,
              }}
            >
              {field => <AmountField field={field} isLoading={isLoading} />}
            </form.Field>
            <FormFieldControl errorTestId="recipient-error" name="recipient">
              <KnownAccountsAutocomplete allowUnknown inputName="recipient" label="To" />
            </FormFieldControl>
          </ModalBody>
          <ModalFooter flexDirection="column" gap="12px">
            <FormSubmitButton isLoading={isLoading} />
            <AddToBatchButton
              isLoading={isLoading}
              onAddToBatch={() => void form.handleSubmit("batch")}
            />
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
