import {
  Center,
  Flex,
  FormLabel,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@maroni/components/ui";
import { type BigNumber } from "bignumber.js";

import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { TezTile } from "../../AssetTiles/TezTile";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { SignPageNetwork, headerText } from "../SignPageHeader";
import { type SignPageProps, useSignPageHelpers } from "../utils";

// TODO: test
export const SignPage = (props: SignPageProps<{ finalizableAmount: BigNumber }>) => {
  const {
    mode,
    operations,
    data: { finalizableAmount },
  } = props;
  const { isLoading, form, signer, onSign, fee } = useSignPageHelpers(operations, mode);

  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <ModalHeader>
            <Center>
              <Heading>Finalize</Heading>
            </Center>
            <SignPageNetwork network={operations.network} />
            <ModalCloseButton />
          </ModalHeader>
          <ModalBody>
            <FormLabel marginTop="24px">From</FormLabel>
            <AddressTile address={operations.sender.address} />

            <Flex alignItems="center" justifyContent="end" marginTop="12px">
              <SignPageFee fee={fee} />
            </Flex>

            <FormLabel marginTop="24px">Withdraw</FormLabel>
            <TezTile mutezAmount={finalizableAmount} />

            <AdvancedSettingsAccordion />
          </ModalBody>
          <ModalFooter>
            <form.Subscribe selector={state => state.canSubmit}>
              {canSubmit => (
                <SignButton
                  isLoading={isLoading}
                  isOuterFormValid={canSubmit}
                  network={operations.network}
                  onSubmit={onSign}
                  signer={signer}
                  text={headerText(operations.type, mode)}
                />
              )}
            </form.Subscribe>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
