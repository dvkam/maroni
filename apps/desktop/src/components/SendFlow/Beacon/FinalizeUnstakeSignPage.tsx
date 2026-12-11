import { Flex, FormLabel, ModalBody, ModalContent } from "@maroni/components/ui";
import { useAccountTotalFinalizableUnstakeAmount } from "@maroni/state";

import { BeaconSignFooter } from "./BeaconSignFooter";
import { type BeaconSignPageProps } from "./BeaconSignPageProps";
import { Header } from "./Header";
import { useSignWithBeacon } from "./useSignWithBeacon";
import { AddressTile } from "../../AddressTile/AddressTile";
import { TezTile } from "../../AssetTiles/TezTile";
import { SignPageFee } from "../SignPageFee";
import { headerText } from "../SignPageHeader";

export const FinalizeUnstakeSignPage = ({ operation, message }: BeaconSignPageProps) => {
  const signing = useSignWithBeacon(operation, message);
  const { fee, form } = signing;
  const totalFinalizableAmount = useAccountTotalFinalizableUnstakeAmount(
    operation.signer.address.pkh
  );
  return (
    <form.AppForm>
      <ModalContent>
        <form onSubmit={e => e.preventDefault()}>
          <Header message={message} mode="single" operation={operation} />
          <ModalBody>
            <Flex alignItems="center" justifyContent="end" marginTop="12px">
              <SignPageFee fee={fee} />
            </Flex>

            <FormLabel marginTop="24px">From</FormLabel>
            <AddressTile address={operation.sender.address} />

            <FormLabel marginTop="24px">Finalize Unstake</FormLabel>
            <TezTile mutezAmount={totalFinalizableAmount} />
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
