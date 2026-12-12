import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Box,
  Flex,
  FormLabel,
  Heading,
  ModalBody,
  ModalContent,
  ModalFooter,
  Text,
} from "@maroni/components/ui";
import {
  OperationCheckCard,
  useAppForm,
  useFormSelector,
  useOperationCheck,
} from "@maroni/components";
import { type TezosToolkit } from "@taquito/taquito";
import {
  type ContractCall,
  type ContractOrigination,
  type Delegation,
  type Stake,
  type TezTransfer,
  Titles,
  type Unstake,
} from "@maroni/core";
import { useAccountTotalFinalizableUnstakeAmount } from "@maroni/state";
import { type Address } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { Header } from "./Header";
import { useColor } from "../../../styles/useColor";
import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { TezTile } from "../../AssetTiles/TezTile";
import { HintsAccordion } from "../../HintsAccordion";
import { JsValueWrap } from "../../JsValueWrap";
import { useSignWithBeacon } from "../Beacon/useSignWithBeacon";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { SigningHeldError } from "../SigningHeldError";
import { type SdkSignPageProps } from "../utils";
import { useSignWithWalletConnect } from "../WalletConnect/useSignWithWalletConnect";

export const SingleSignPage = (signProps: SdkSignPageProps) => {
  const color = useColor();

  const totalFinalizableAmount = useAccountTotalFinalizableUnstakeAmount(
    signProps.operation.signer.address.pkh
  );
  const operation = signProps.operation.operations[0];
  const operationType =
    signProps.operation.operations.length === 1 && operation ? operation.type : "batch";

  const form = useAppForm({ defaultValues: { executeParams: signProps.operation.estimates } });
  const executeParams = useFormSelector(form.store, state => state.values.executeParams);
  const isOuterFormValid = useFormSelector(form.store, state => state.canSubmit && state.isValid);

  const beaconCalculatedProps = useSignWithBeacon({ ...signProps, executeParams });
  const walletConnectCalculatedProps = useSignWithWalletConnect({ ...signProps, executeParams });
  const calculatedProps =
    signProps.headerProps.requestId.sdkType === "beacon"
      ? beaconCalculatedProps
      : walletConnectCalculatedProps;
  // Every dApp operation request on the web opens this page: Beacon and WalletConnect, single
  // operations and batches. The check starts as it opens and holds nothing up while it runs.
  const operationCheck = useOperationCheck({
    operations: signProps.operation,
    verifiedOrigin: signProps.headerProps.verifiedOrigin,
  });
  // A result that asks for a confirmation can arrive after the click on Sign, while the key is
  // being unlocked. It still stops the operation, before anything is sent or the dApp is answered.
  const onSign = async (tezosToolkit: TezosToolkit) => {
    if (operationCheck.isSigningGatedNow()) {
      throw new SigningHeldError();
    }
    return calculatedProps.onSign(tezosToolkit);
  };

  /**
   * FA1/2 are impossible to get here because we don't parse them
   * instead we get a generic contract call
   * contract_origination is not supported yet
   * check {@link beacon#partialOperationToOperation} for details
   */

  if (!(operationType in Titles)) {
    throw new CustomError("Unsupported operation type");
  }

  const fields: {
    mutezAmount?: string;
    from?: Address;
    to?: Address;
    contract?: Address;
    entrypoint?: string;
    args?: unknown;
    code?: unknown;
    storage?: unknown;
    operations?: unknown;
    transactionCount?: number;
  } = {};

  switch (operationType) {
    case "tez":
      fields["mutezAmount"] = (operation as TezTransfer).amount;
      fields["from"] = signProps.operation.sender.address;
      fields["to"] = (operation as TezTransfer).recipient;
      break;
    case "contract_call":
      fields["mutezAmount"] = (operation as ContractCall).amount;
      fields["contract"] = (operation as ContractCall).contract;
      fields["entrypoint"] = (operation as ContractCall).entrypoint;
      fields["args"] = (operation as ContractCall).args;
      break;
    case "delegation":
      fields["from"] = signProps.operation.signer.address;
      fields["to"] = (operation as Delegation).recipient;
      break;
    case "undelegation":
      break;
    case "contract_origination":
      fields["code"] = (operation as ContractOrigination).code;
      fields["storage"] = (operation as ContractOrigination).storage;
      break;
    case "stake":
      fields["from"] = signProps.operation.sender.address;
      fields["mutezAmount"] = (operation as Stake).amount;
      break;
    case "unstake":
      fields["from"] = signProps.operation.sender.address;
      fields["mutezAmount"] = (operation as Unstake).amount;
      break;
    case "finalize_unstake":
      fields["from"] = signProps.operation.sender.address;
      fields["mutezAmount"] = totalFinalizableAmount.toFixed();
      break;
    case "batch":
      fields["from"] = signProps.operation.signer.address;
      fields["operations"] = signProps.operation.operations;
      fields["transactionCount"] = signProps.operation.operations.length;
      break;
    case "fa2": {
      throw new Error('Not implemented yet: "fa2" case');
    }
    case "fa1.2": {
      throw new Error('Not implemented yet: "fa1.2" case');
    }
  }

  const AddressLabelAndTile = (heading: string, address: Address | undefined) => {
    if (!address) {
      return null;
    }
    return (
      <Flex flexDirection="column">
        <FormLabel marginTop="24px">{heading}</FormLabel>
        <AddressTile address={address} />
      </Flex>
    );
  };

  const JsLabelAndCode = (heading: string, code: unknown) => {
    if (!code) {
      return null;
    }
    return (
      <Flex flexDirection="column">
        <Accordion marginTop="16px" allowToggle={true}>
          <AccordionItem background={color("100")} border="none" borderRadius="8px">
            <AccordionButton>
              <Heading flex="1" textAlign="left" marginY="10px" size="md">
                {heading}
              </Heading>
              <AccordionIcon />
            </AccordionButton>
            <AccordionPanel overflowY="auto" maxHeight="300px" padding="10px 0 0">
              <JsValueWrap value={code} />
            </AccordionPanel>
          </AccordionItem>
        </Accordion>
      </Flex>
    );
  };

  const TransactionCount = (transactionCount: number | undefined) => {
    if (!transactionCount) {
      return null;
    }
    return (
      <Flex alignItems="center" justifyContent="space-between" marginY="12px" paddingX="4px">
        <Flex>
          <Text marginRight="4px" color={color("450")} size="sm">
            Transactions:
          </Text>
          <Text color={color("400")} data-testid="transaction-length" size="sm">
            {transactionCount}
          </Text>
        </Flex>
      </Flex>
    );
  };

  const formFields = {
    mutezAmount: TezTile(
      fields["mutezAmount"] !== undefined ? { mutezAmount: fields["mutezAmount"] } : {}
    ),
    from: AddressLabelAndTile("From", fields["from"]),
    to: AddressLabelAndTile("To", fields["to"]),
    contract: AddressLabelAndTile("Contract", fields["contract"]),
    code: JsLabelAndCode("Code", fields["code"]),
    storage: JsLabelAndCode("Storage", fields["storage"]),
    // Only a contract call has an entrypoint; for anything else the accordion would open on nothing.
    entrypoint:
      fields["entrypoint"] === undefined
        ? null
        : JsLabelAndCode("Entrypoint", {
            entrypoint: fields["entrypoint"],
            values: fields["args"],
          }),
    operations: JsLabelAndCode("Operations", fields["operations"]),
    transactionCount: TransactionCount(fields["transactionCount"]),
  };

  const renderField = (key: keyof typeof formFields) => formFields[key];

  return (
    <form.AppForm>
      <ModalContent data-testid={operationType}>
        <form>
          <Header
            headerProps={signProps.headerProps}
            network={signProps.operation.network}
            {...(Titles[operationType] !== undefined ? { title: Titles[operationType] } : {})}
          />
          <HintsAccordion signPage={operationType} />
          <ModalBody>
            {fields["mutezAmount"] && renderField("mutezAmount")}

            <Flex alignItems="center" justifyContent="end" marginTop="12px">
              <SignPageFee fee={calculatedProps.fee} />
            </Flex>

            {renderField("from")}
            {renderField("to")}
            {renderField("contract")}
            {renderField("code")}
            {renderField("storage")}
            {renderField("entrypoint")}

            {renderField("operations")}
            {renderField("transactionCount")}

            <AdvancedSettingsAccordion />
          </ModalBody>
          <Box marginTop="24px">
            <OperationCheckCard operationCheck={operationCheck} />
          </Box>
          <ModalFooter>
            <SignButton
              isDisabled={operationCheck.isSigningGated}
              isLoading={calculatedProps.isSigning}
              isOuterFormValid={isOuterFormValid}
              network={signProps.operation.network}
              onSubmit={onSign}
              signer={signProps.operation.signer}
            />
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
