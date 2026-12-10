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
import { type Unstake } from "@maroni/core";
import { type RawPkh, TEZ, TEZ_DECIMALS, parsePkh, tezToMutez } from "@maroni/tezos";
import { BigNumber } from "bignumber.js";

import { SignPage } from "./SignPage";
import { TezTile } from "../../AssetTiles/TezTile";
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
    if (tezToMutez(value).gt(BigNumber(stakedBalance))) {
      return "Amount must be less than or equal to the staked balance";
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
            <FormLabel>Stake amount</FormLabel>
            <TezTile mutezAmount={stakedBalance} />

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

const toOperation = (formValues: FormValues): Unstake => ({
  type: "unstake",
  amount: tezToMutez(formValues.prettyAmount).toFixed(),
  sender: parsePkh(formValues.sender),
});
