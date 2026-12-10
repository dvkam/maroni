import { useAppForm } from "@maroni/components";
import {
  Flex,
  FormLabel,
  Heading,
  InputGroup,
  ModalBody,
  ModalContent,
  ModalFooter,
  Text,
} from "@maroni/components/ui";
import { type FA2Transfer, type NFTBalance } from "@maroni/core";
import { type RawPkh, parseContractPkh, parsePkh } from "@maroni/tezos";

import { SignPage } from "./SignPage";
import colors from "../../../style/colors";
import { KnownAccountsAutocomplete, OwnedAccountsAutocomplete } from "../../AddressAutocomplete";
import {
  FieldErrorMessage,
  FormFieldControl,
  FormNumberInput,
  validateAddress,
} from "../../FormFields";
import { FormPageHeader } from "../FormPageHeader";
import {
  useAddToBatchFormAction,
  useHandleOnSubmitFormActions,
  useOpenSignPageFormAction,
} from "../onSubmitFormActionHooks";
import { SendNFTRecapTile } from "../SendNFTRecapTile";
import { type FormPagePropsWithSender, FormSubmitButtons, formDefaultValues } from "../utils";

export type FormValues = {
  quantity: number;
  sender: RawPkh;
  recipient: RawPkh;
};

export const FormPage = (props: FormPagePropsWithSender<FormValues> & { nft: NFTBalance }) => {
  const { nft } = props;

  const openSignPage = useOpenSignPageFormAction({
    SignPage,
    signPageExtraData: { nft },
    FormPage,
    defaultFormPageProps: props,
    toOperation: toOperation(nft),
  });

  const addToBatch = useAddToBatchFormAction(toOperation(nft));

  const {
    onFormSubmitActionHandlers: [onSingleSubmit, onBatchSubmit],
    isLoading,
  } = useHandleOnSubmitFormActions([openSignPage, addToBatch]);

  const defaults: Partial<FormValues> = formDefaultValues(props);

  const form = useAppForm({
    defaultValues: {
      quantity: defaults.quantity ?? 1,
      sender: defaults.sender ?? "",
      recipient: defaults.recipient ?? "",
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

  const validateQuantity = ({ value }: { value: number }): string | undefined => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return "Quantity is required";
    }
    if (value < 1) {
      return "Min quantity is 1";
    }
    if (value > Number(nft.balance)) {
      return `Max quantity is ${nft.balance}`;
    }
    return undefined;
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
            <Flex marginBottom="12px">
              <SendNFTRecapTile nft={props.nft} />
            </Flex>
            <Flex alignItems="center">
              <Heading marginRight="4px" color={colors.gray[450]} size="sm">
                Owned:
              </Heading>
              <Text color={colors.gray[400]} data-testid="nft-owned" size="sm">
                {nft.balance}
              </Text>
            </Flex>

            <form.AppField
              name="quantity"
              validators={{
                onMount: validateQuantity,
                onChange: validateQuantity,
              }}
            >
              {() => (
                <FormFieldControl marginTop="24px">
                  <FormLabel>
                    <Flex alignItems="center">
                      <Heading marginRight="8px" size="md">
                        Quantity:
                      </Heading>
                      <Flex alignItems="center">
                        <InputGroup width="75px">
                          <FormNumberInput
                            width="60px"
                            color="white"
                            data-testid="quantity-input"
                            step={1}
                          />
                        </InputGroup>
                        <Text data-testid="out-of-nft">out of {nft.balance}</Text>
                      </Flex>
                    </Flex>
                  </FormLabel>
                  <FieldErrorMessage data-testid="quantity-error" />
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
                  <OwnedAccountsAutocomplete allowUnknown={false} isDisabled label="From" />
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
  (nft: NFTBalance) =>
  (formValues: FormValues): FA2Transfer => ({
    type: "fa2",
    sender: parsePkh(formValues.sender),
    recipient: parsePkh(formValues.recipient),
    contract: parseContractPkh(nft.contract),
    tokenId: nft.tokenId,
    amount: formValues.quantity.toString(), // We assume NFT has 0 decimals
  });
