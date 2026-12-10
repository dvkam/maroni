import {
  Flex,
  FormLabel,
  Heading,
  Icon,
  Input,
  InputGroup,
  InputRightElement,
  ModalBody,
  ModalContent,
  ModalFooter,
  Text,
  VStack,
} from "@maroni/components/ui";
import {
  type AnyFieldApi,
  useAppForm,
  useFormSelector,
  useMultiFormStore,
} from "@maroni/components";
import { type FA2Transfer, type NFTBalance } from "@maroni/core";
import { useCurrentAccount } from "@maroni/state";
import { type RawPkh, parseContractPkh, parsePkh } from "@maroni/tezos";

import { NFTTile } from "./NFTTile";
import { SignPage } from "./SignPage";
import { ChevronDownIcon } from "../../../assets/icons";
import { useColor } from "../../../styles/useColor";
import { KnownAccountsAutocomplete } from "../../AddressAutocomplete";
import { FormFieldControl } from "../../form/FormFieldControl";
import { FormPageHeader } from "../FormPageHeader";
import { usePreviewOperation } from "../onSubmitFormActionHooks";
import { type FormPageProps, FormSubmitButton, formDefaultValues } from "../utils";

export type FormValues = {
  quantity: number | string;
  sender: RawPkh;
  recipient: RawPkh;
};

const QuantityField = ({ field, balance }: { field: AnyFieldApi; balance: string }) => {
  const color = useColor();
  const raw = useFormSelector(field.store, state => state.value);
  const value = typeof raw === "number" || typeof raw === "string" ? raw : "";

  return (
    <FormFieldControl errorTestId="quantity-error" name="quantity">
      <FormLabel>
        <Flex justifyContent="space-between">
          <Heading marginRight="8px" size="md">
            Quantity
          </Heading>

          <Flex>
            <Heading marginRight="4px" color={color("700")} size="md">
              Owned:
            </Heading>
            <Text color={color("700")} data-testid="nft-owned" size="md">
              {balance}
            </Text>
          </Flex>
        </Flex>
      </FormLabel>

      <InputGroup>
        <Input
          data-testid="quantity-input"
          name={field.name}
          onBlur={field.handleBlur}
          onChange={event => field.handleChange(event.target.value)}
          step={1}
          type="number"
          value={value}
        />

        <InputRightElement
          marginRight="10px"
          color={color("400")}
          fontSize="sm"
          _hover={{ color: color("500") }}
          cursor="pointer"
          onClick={e => e.stopPropagation()}
        >
          <Icon as={ChevronDownIcon} width="24px" height="24px" />
        </InputRightElement>
      </InputGroup>
    </FormFieldControl>
  );
};

export const FormPage = (props: FormPageProps<FormValues> & { nft: NFTBalance }) => {
  const { nft } = props;
  const sender = useCurrentAccount()!;
  const draft = useMultiFormStore();
  const { previewOperation, isLoading } = usePreviewOperation(toOperation(nft), SignPage, { nft });

  const form = useAppForm({
    defaultValues: draft.mergeDefaults({
      quantity: 1,
      sender: "",
      recipient: "",
      ...formDefaultValues({ ...props, sender }),
    } as FormValues),
    onSubmit: async ({ value }) => {
      draft.commit(value);
      await previewOperation(value);
    },
  });

  const validateQuantity = ({ value }: { value: number | string }) => {
    const str = String(value).trim();
    if (!str) {
      return "Quantity is required";
    }
    const num = Number(str);
    if (num > Number(nft.balance)) {
      return `Max quantity is ${nft.balance}`;
    }
    if (num < 1) {
      return "Min quantity is 1";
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

          <ModalBody>
            <VStack spacing="24px">
              <NFTTile nft={props.nft} />

              <form.Field
                name="quantity"
                validators={{
                  onMount: validateQuantity,
                  onChange: validateQuantity,
                }}
              >
                {field => <QuantityField balance={nft.balance} field={field} />}
              </form.Field>

              <FormFieldControl errorTestId="recipient-error" name="recipient">
                <KnownAccountsAutocomplete allowUnknown inputName="recipient" label="To" />
              </FormFieldControl>
            </VStack>
          </ModalBody>

          <ModalFooter>
            <FormSubmitButton isLoading={isLoading} />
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
