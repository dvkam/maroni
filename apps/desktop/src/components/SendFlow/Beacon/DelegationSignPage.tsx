import { Flex, FormLabel, ModalBody, ModalContent } from "@maroni/components/ui";
import { type Delegation } from "@maroni/core";

import { BeaconSignFooter } from "./BeaconSignFooter";
import { type BeaconSignPageProps } from "./BeaconSignPageProps";
import { Header } from "./Header";
import { useSignWithBeacon } from "./useSignWithBeacon";
import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { SignPageFee } from "../SignPageFee";
import { headerText } from "../SignPageHeader";

export const DelegationSignPage = ({ operation, message }: BeaconSignPageProps) => {
  const { recipient } = operation.operations[0] as Delegation;

  const signing = useSignWithBeacon(operation, message);
  const { fee, form } = signing;

  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <Header message={message} mode="single" operation={operation} />
          <ModalBody>
            <FormLabel>From</FormLabel>
            <AddressTile address={operation.signer.address} />

            <Flex
              alignItems="center"
              justifyContent="end"
              marginTop="12px"
              marginBottom="24px"
              paddingX="4px"
            >
              <Flex alignItems="center">
                <SignPageFee fee={fee} />
              </Flex>
            </Flex>

            <FormLabel>To</FormLabel>
            <AddressTile address={recipient} />

            <AdvancedSettingsAccordion />
          </ModalBody>
          <BeaconSignFooter
            operation={operation}
            signing={signing}
            text={headerText(operation.type, "single")}
          />
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
