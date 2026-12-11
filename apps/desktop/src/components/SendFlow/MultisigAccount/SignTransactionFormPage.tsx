import {
  Box,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  ModalBody,
  ModalContent,
  ModalFooter,
  Text,
} from "@maroni/components/ui";
import { type TezosToolkit } from "@taquito/taquito";
import { multisigsActions, useAppDispatch, useAsyncActionHandler } from "@maroni/state";
import { parsePkh } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { type FormValues } from "./FormValues";
import colors from "../../../style/colors";
import { OwnedImplicitAccountsAutocomplete } from "../../AddressAutocomplete";
import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { validateAddress } from "../../FormFields";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { SignPageHeader } from "../SignPageHeader";
import { type SignPageProps, useSignPageHelpers } from "../utils";

export const SignTransactionFormPage = (props: SignPageProps<FormValues>) => {
  const dispatch = useAppDispatch();

  const { isLoading: contractNameObtainingIsLoading, handleAsyncAction } = useAsyncActionHandler();

  const {
    mode,
    operations: initialOperations,
    data: { threshold, signers, name },
  } = props;

  const {
    fee,
    operations,
    estimationFailed,
    isLoading: contractCreationIsLoading,
    form,
    reEstimate,
    signer,
    onSign: originateContract,
  } = useSignPageHelpers(initialOperations, mode);

  const isLoading = contractNameObtainingIsLoading || contractCreationIsLoading;
  /**
   * To save the multisig account name we need to know the contract address
   * We don't know it until after we successfully originated the contract
   * Once we obtained it we can save the mapping between
   * the contract address and its chosen label
   */
  const onSign = (tezosToolkit: TezosToolkit) =>
    handleAsyncAction(async () => {
      const operation = await originateContract(tezosToolkit);

      if (!operation) {
        /**
         * In case the operation was successfully originated, but we couldn't
         * fetch the contract address, we won't assign the provided label and
         * the contract will appear with a default label
         */
        throw new CustomError("An error occurred during contract origination");
      }

      const pkh = (await operation.getOriginatedContractAddresses())[0];
      if (pkh) {
        dispatch(multisigsActions.addMultisigLabel({ pkh, label: name }));
      }
    });

  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <SignPageHeader
            {...props}
            description="Please review the details and then continue to submit contract."
            network={operations.network}
            operationsType={operations.type}
            signer={signer}
            title="Review & Submit"
          />
          <ModalBody>
            <Text
              marginBottom="24px"
              padding="14px"
              color={colors.gray[50]}
              background={colors.gray[800]}
              borderRadius="6px"
              data-testid="contract-name"
            >
              {name}
            </Text>

            <AdvancedSettingsAccordion />

            <FormLabel marginTop="24px">Approvers</FormLabel>
            <Flex flexDirection="column" gap="12px" marginBottom="12px" data-testid="approvers">
              {signers.map(signer => (
                <AddressTile
                  key={signer.val}
                  address={parsePkh(signer.val)}
                  data-testid={`approver-${signer.val}`}
                />
              ))}
            </Flex>
            <Flex justifyContent="flex-end">
              <Threshold signersAmount={signers.length} threshold={threshold} />
            </Flex>

            <Box>
              <form.AppField
                name="signer"
                validators={{
                  onMount: ({ value }) => validateAddress(value),
                  onChange: ({ value }) => validateAddress(value),
                }}
              >
                {() => (
                  <FormControl marginTop="24px" marginBottom="12px">
                    <OwnedImplicitAccountsAutocomplete
                      allowUnknown={false}
                      isLoading={isLoading}
                      keepValid
                      label="Creation Fee Payer"
                      onUpdate={reEstimate}
                    />
                  </FormControl>
                )}
              </form.AppField>
              <Flex justifyContent="flex-end">
                <SignPageFee fee={fee} />
              </Flex>
            </Box>
          </ModalBody>

          <ModalFooter>
            <form.Subscribe selector={state => state.canSubmit}>
              {canSubmit => (
                <SignButton
                  isDisabled={estimationFailed}
                  isLoading={isLoading}
                  isOuterFormValid={canSubmit}
                  network={operations.network}
                  onSubmit={onSign}
                  signer={signer}
                  text="Submit Contract"
                />
              )}
            </form.Subscribe>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};

const Threshold = ({ threshold, signersAmount }: { threshold: number; signersAmount: number }) => (
  <Flex alignItems="center" data-testid="threshold">
    <Heading marginRight="4px" color={colors.gray[450]} size="sm">
      No. of approvals:
    </Heading>
    <Text color={colors.gray[400]} size="sm">
      {`${threshold} out of ${signersAmount}`}
    </Text>
  </Flex>
);
