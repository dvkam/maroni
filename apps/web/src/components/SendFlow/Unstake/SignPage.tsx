import { Flex, FormLabel, ModalBody, ModalContent, ModalFooter } from "@maroni/components/ui";
import { type Unstake } from "@maroni/core";

import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { TezTile } from "../../AssetTiles/TezTile";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { SignPageHeader } from "../SignPageHeader";
import { type SignPageProps, useSignPageHelpers } from "../utils";
// TODO: test
export const SignPage = (props: SignPageProps<{ stakedBalance: number }>) => {
  const {
    operations,
    data: { stakedBalance },
  } = props;
  const { isValid, isLoading, form, signer, onSign, fee } = useSignPageHelpers(operations);
  const { amount: mutezAmount } = operations.operations[0] as Unstake;

  return (
    <form.AppForm>
      <ModalContent>
        <form>
          <SignPageHeader network={operations.network} />
          <ModalBody>
            <FormLabel marginTop="24px">From</FormLabel>
            <AddressTile address={operations.sender.address} />

            <Flex alignItems="center" justifyContent="end" marginTop="12px">
              <SignPageFee fee={fee} />
            </Flex>

            <FormLabel marginTop="24px">Stake amount</FormLabel>
            <TezTile mutezAmount={stakedBalance} />

            <FormLabel marginTop="24px">Amount to unstake</FormLabel>
            <TezTile mutezAmount={mutezAmount} />

            <AdvancedSettingsAccordion />
          </ModalBody>
          <ModalFooter>
            <SignButton
              isLoading={isLoading}
              isOuterFormValid={isValid}
              network={operations.network}
              onSubmit={onSign}
              signer={signer}
            />
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
