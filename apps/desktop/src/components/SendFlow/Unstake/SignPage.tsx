import { Flex, FormLabel, ModalBody, ModalContent, ModalFooter } from "@maroni/components/ui";
import { type Unstake } from "@maroni/core";

import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { TezTile } from "../../AssetTiles/TezTile";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { SignPageHeader, headerText } from "../SignPageHeader";
import { type SignPageProps, useSignPageHelpers } from "../utils";
// TODO: test
export const SignPage = (props: SignPageProps<{ stakedBalance: number }>) => {
  const {
    mode,
    operations,
    data: { stakedBalance },
  } = props;
  const { isLoading, form, signer, onSign, fee } = useSignPageHelpers(operations, mode);
  const { amount: mutezAmount } = operations.operations[0] as Unstake;

  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <SignPageHeader
            {...props}
            network={operations.network}
            operationsType={operations.type}
            signer={operations.signer}
          />
          <ModalBody>
            <FormLabel marginTop="24px">From</FormLabel>
            <AddressTile address={operations.sender.address} />

            <Flex alignItems="center" justifyContent="end" marginTop="12px">
              <SignPageFee fee={fee} />
            </Flex>

            <FormLabel marginTop="24px">Stake amount</FormLabel>
            <TezTile mutezAmount={stakedBalance} />

            <FormLabel marginTop="24px">Amount to Unstake</FormLabel>
            <TezTile mutezAmount={mutezAmount} />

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
