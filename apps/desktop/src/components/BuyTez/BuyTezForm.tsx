import { FormSubmitButton, useAppForm } from "@maroni/components";
import {
  Box,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useSelectedNetwork } from "@maroni/state";
import { type RawPkh } from "@maroni/tezos";

import colors from "../../style/colors";
import { OwnedImplicitAccountsAutocomplete } from "../AddressAutocomplete";
import { FieldErrorMessage, FormFieldControl, validateAddress } from "../FormFields";

export const BuyTezForm = ({ recipient: defaultRecipient = "" }: { recipient?: RawPkh }) => {
  const network = useSelectedNetwork();
  const isMainnet = network.name === "mainnet";
  const title = isMainnet ? "Buy Tez" : "Request Tez from faucet";

  const form = useAppForm({
    defaultValues: {
      address: defaultRecipient,
    },
  });

  let actionURL = network.buyTezUrl;
  if (network.buyTezUrl && isMainnet) {
    actionURL += "/default/widget/";
  }

  return (
    <form.AppForm>
      <ModalContent>
        <form action={actionURL} rel="noreferrer noopener" target="_blank">
          <ModalCloseButton />
          <ModalHeader marginBottom="10px" textAlign="center">
            Buy Tez
          </ModalHeader>
          {isMainnet && (
            <>
              <input name="commodity" type="hidden" value="XTZ:Tezos" />
              <Text color={colors.gray[400]} textAlign="center" size="sm">
                Please select the recipient account.
              </Text>
              <ModalBody>
                <form.AppField
                  name="address"
                  validators={{
                    onMount: ({ value }) => validateAddress(value),
                    onChange: ({ value }) => validateAddress(value),
                  }}
                >
                  {() => (
                    <FormFieldControl data-testid="buy-tez-selector" paddingY={5}>
                      <OwnedImplicitAccountsAutocomplete
                        allowUnknown={false}
                        isDisabled={!!defaultRecipient}
                        label="Recipient Account"
                      />
                      <FieldErrorMessage />
                    </FormFieldControl>
                  )}
                </form.AppField>
              </ModalBody>
            </>
          )}

          <ModalFooter>
            <Box width="100%" data-testid="buy-tez-button">
              <FormSubmitButton width="100%" marginBottom={2} size="lg">
                {title}
              </FormSubmitButton>
            </Box>
          </ModalFooter>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
