import { Flex, FormLabel, ModalBody, ModalContent, ModalFooter } from "@maroni/components/ui";
import { type TezTransfer } from "@maroni/core";

import { type BeaconSignPageProps } from "./BeaconSignPageProps";
import { Header } from "./Header";
import { useSignWithBeacon } from "./useSignWithBeacon";
import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { TezTile } from "../../AssetTiles/TezTile";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { headerText } from "../SignPageHeader";

export const TezSignPage = ({ operation, message }: BeaconSignPageProps) => {
  const { amount: mutezAmount, recipient } = operation.operations[0] as TezTransfer;

  const { isSigning, onSign, network, fee, form } = useSignWithBeacon(operation, message);

  return (
    <form.AppForm>
      <ModalContent data-testid="TezSignPage">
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
            <AddressTile address={recipient} />

            <AdvancedSettingsAccordion />
          </ModalBody>
          <ModalFooter>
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
