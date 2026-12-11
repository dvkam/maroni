import { Box, ModalFooter } from "@maroni/components/ui";
import { type TezosToolkit } from "@taquito/taquito";
import { OperationCheckCard, SIGNING_HELD_BY_CHECK, useOperationCheck } from "@maroni/components";
import { type EstimatedAccountOperations } from "@maroni/core";
import { CustomError } from "@maroni/utils";

import { type useSignWithBeacon } from "./useSignWithBeacon";
import { SignButton } from "../SignButton";

type BeaconSignFooterProps = {
  operation: EstimatedAccountOperations;
  signing: ReturnType<typeof useSignWithBeacon>;
  text: string;
  padding?: string;
};

/**
 * The end of every page that signs a dApp's operation request: the checks run before signing,
 * then the sign button. A page signs through this, so none can leave the checks out.
 */
export const BeaconSignFooter = ({ operation, signing, text, padding }: BeaconSignFooterProps) => {
  const { form, isSigning, network, onSign } = signing;
  // Beacon vouches for no site: the dApp's metadata is its own claim, so no origin is passed.
  const operationCheck = useOperationCheck({ operations: operation });

  // A result that asks for a confirmation can arrive after the click on Sign, while the key is
  // being unlocked. It still stops the operation, before anything is sent or the dApp is answered.
  const sign = async (tezosToolkit: TezosToolkit) => {
    if (operationCheck.isSigningGatedNow()) {
      throw new CustomError(SIGNING_HELD_BY_CHECK);
    }
    return onSign(tezosToolkit);
  };

  return (
    <>
      <Box marginTop="24px">
        <OperationCheckCard operationCheck={operationCheck} />
      </Box>
      <ModalFooter {...(padding === undefined ? {} : { padding })}>
        <form.Subscribe selector={state => state.canSubmit}>
          {canSubmit => (
            <SignButton
              isDisabled={operationCheck.isSigningGated}
              isLoading={isSigning}
              isOuterFormValid={canSubmit}
              network={network}
              onSubmit={sign}
              signer={operation.signer}
              text={text}
            />
          )}
        </form.Subscribe>
      </ModalFooter>
    </>
  );
};
