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
import {
  type FA12TokenBalance,
  type FA2TokenBalance,
  type FA2Transfer,
  type TokenTransfer,
  formatTokenAmount,
  getRealAmount,
  tokenDecimals,
  tokenSymbolSafe,
} from "@maroni/core";
import { type RawPkh, parseContractPkh, parsePkh } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { SignPage } from "./SignPage";
import { KnownAccountsAutocomplete } from "../../AddressAutocomplete";
import { TokenTile } from "../../AssetTiles";
import { FormFieldControl } from "../../form/FormFieldControl";
import { FormPageHeader } from "../FormPageHeader";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import {
  AddToBatchButton,
  type FormPagePropsWithSender,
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

const TokenAmountField = ({
  field,
  isLoading,
  smallestUnit,
  symbol,
}: {
  field: AnyFieldApi;
  isLoading: boolean;
  smallestUnit: string;
  symbol: string;
}) => {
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
          placeholder={smallestUnit}
          step={smallestUnit}
          type="number"
          value={value}
        />
        <InputRightElement paddingRight="12px" data-testid="token-symbol">
          {symbol}
        </InputRightElement>
      </InputGroup>
    </FormFieldControl>
  );
};

export const FormPage = (
  props: FormPagePropsWithSender<FormValues> & { token: FA12TokenBalance | FA2TokenBalance }
) => {
  const { token } = props;
  const openSignPage = useOpenSignPageFormAction({
    SignPage,
    signPageExtraData: { token },
    FormPage,
    defaultFormPageProps: props,
    toOperation: toOperation(token),
  });

  const addToBatch = useAddToBatchFormAction(toOperation(token));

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

  const decimals = tokenDecimals(token);
  const prettyBalance = formatTokenAmount(token.balance, decimals);
  const smallestUnit = getSmallestUnit(Number(decimals));

  const validateAmount = ({ value }: { value: string }) => {
    if (!value) {
      return "Amount is required";
    }
    if (BigNumber(value).gt(prettyBalance)) {
      return `Max amount is ${prettyBalance}`;
    }
    const decimalCheck = makeValidateDecimals(Number(decimals))(value);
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
          <FormPageHeader />
          <ModalBody gap="24px">
            <FormControl data-testid="available-balance">
              <FormLabel>Available balance</FormLabel>
              <TokenTile amount={token.balance} token={token} />
            </FormControl>
            <form.Field
              name="prettyAmount"
              validators={{
                onMount: validateAmount,
                onChange: validateAmount,
              }}
            >
              {field => (
                <TokenAmountField
                  field={field}
                  isLoading={isLoading}
                  smallestUnit={smallestUnit}
                  symbol={tokenSymbolSafe(token)}
                />
              )}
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

const toOperation =
  (token: FA12TokenBalance | FA2TokenBalance) =>
  (formValues: FormValues): TokenTransfer => {
    const fa2Operation: FA2Transfer = {
      type: "fa2",
      sender: parsePkh(formValues.sender),
      recipient: parsePkh(formValues.recipient),
      contract: parseContractPkh(token.contract),
      tokenId: token.tokenId,
      amount: getRealAmount(token, formValues.prettyAmount),
    };

    if (token.type === "fa2") {
      return fa2Operation;
    }

    return { ...fa2Operation, type: "fa1.2", tokenId: "0" };
  };
