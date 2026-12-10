import { useAppForm } from "@maroni/components";
import {
  FormLabel,
  InputGroup,
  InputRightElement,
  ModalBody,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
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
  type FormPagePropsWithSender,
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

  const decimals = tokenDecimals(token);
  const prettyBalance = formatTokenAmount(token.balance, decimals);
  const smallestUnit = getSmallestUnit(Number(decimals));
  const validateDecimals = makeValidateDecimals(Number(decimals));

  const validateAmount = ({ value }: { value: string }): string | undefined => {
    if (value.length === 0) {
      return "Amount is required";
    }
    if (BigNumber(value).gt(BigNumber(prettyBalance))) {
      return `Max amount is ${prettyBalance}`;
    }
    const result = validateDecimals(value);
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
                      placeholder={smallestUnit}
                      step={smallestUnit}
                      type="number"
                    />
                    <InputRightElement paddingRight="12px" data-testid="token-symbol">
                      {tokenSymbolSafe(token)}
                    </InputRightElement>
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
                  <OwnedAccountsAutocomplete allowUnknown={false} isDisabled={true} label="From" />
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
                />
              )}
            </form.Subscribe>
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
