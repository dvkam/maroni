import { Flex, FormLabel, ModalBody, ModalContent, ModalFooter } from "@maroni/components/ui";

import { AddressTile } from "../../AddressTile/AddressTile";
import { AdvancedSettingsAccordion } from "../../AdvancedSettingsAccordion";
import { SignButton } from "../SignButton";
import { SignPageFee } from "../SignPageFee";
import { SignPageHeader } from "../SignPageHeader";
import { type SignPageProps, useSignPageHelpers } from "../utils";

export const SignPage = (props: SignPageProps) => {
  const { operations: initialOperations } = props;

  const { fee, estimationFailed, isValid, isLoading, form, signer, onSign } =
    useSignPageHelpers(initialOperations);
  return (
    <form.AppForm>
      <ModalContent>
        <form>
          <SignPageHeader network={initialOperations.network} />
          <ModalBody>
            <FormLabel>From</FormLabel>
            <AddressTile address={signer.address} />

            <Flex alignItems="center" justifyContent="end" marginTop="12px" paddingX="4px">
              <SignPageFee fee={fee} />
            </Flex>

            <AdvancedSettingsAccordion />
          </ModalBody>
          <ModalFooter>
            <SignButton
              isDisabled={estimationFailed}
              isLoading={isLoading}
              isOuterFormValid={isValid}
              network={initialOperations.network}
              onSubmit={onSign}
              signer={signer}
            />
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
