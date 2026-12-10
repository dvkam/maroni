import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Box,
  Flex,
  FormLabel,
  ModalBody,
  ModalContent,
  ModalFooter,
} from "@maroni/components/ui";
import { type ContractCall } from "@maroni/core";

import { type BeaconSignPageProps } from "./BeaconSignPageProps";
import { Header } from "./Header";
import { useSignWithBeacon } from "./useSignWithBeacon";
import colors from "../../../style/colors";
import { JsValueWrap } from "../../AccountDrawer/JsValueWrap";
import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { TezTile } from "../../AssetTiles/TezTile";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { headerText } from "../SignPageHeader";

export const ContractCallSignPage = ({ operation, message }: BeaconSignPageProps) => {
  const {
    amount: mutezAmount,
    contract,
    entrypoint,
    args,
  } = operation.operations[0] as ContractCall;
  const { isSigning, onSign, network, fee, form } = useSignWithBeacon(operation, message);

  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <Header message={message} mode="single" operation={operation} />
          <ModalBody>
            <TezTile mutezAmount={mutezAmount} />

            <Flex alignItems="center" justifyContent="end" marginTop="12px">
              <SignPageFee fee={fee} />
            </Flex>

            <FormLabel marginTop="24px">From </FormLabel>
            <AddressTile address={operation.sender.address} />

            <FormLabel marginTop="24px">To </FormLabel>
            <AddressTile address={contract} />

            <FormLabel marginTop="24px">Contract Call Parameter</FormLabel>
            <Accordion allowToggle={true}>
              <AccordionItem background={colors.gray[800]} border="none" borderRadius="8px">
                <AccordionButton>
                  <Box flex="1" textAlign="left">
                    JSON
                  </Box>
                  <AccordionIcon />
                </AccordionButton>
                <AccordionPanel>
                  <JsValueWrap value={{ entrypoint, values: args }} />
                </AccordionPanel>
              </AccordionItem>
            </Accordion>
            <AdvancedSettingsAccordion />
          </ModalBody>
          <ModalFooter padding="16px 0 0 0">
            <form.Subscribe selector={state => state.canSubmit}>
              {canSubmit => (
                <SignButton
                  isLoading={isSigning}
                  isOuterFormValid={canSubmit}
                  network={network}
                  onSubmit={onSign}
                  signer={operation.signer}
                  text={headerText(operation.type, "single")}
                />
              )}
            </form.Subscribe>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
