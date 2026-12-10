import { useTypedAppFormContext } from "@maroni/components";
import { FormControl } from "@maroni/components/ui";
import { type Account, type AccountOperations } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import { AvailableSignersAutocomplete } from "../AddressAutocomplete";
import { validateAddress } from "../FormFields";

const SignerField = ({
  sender,
  isLoading,
  reEstimate,
}: {
  sender: Account;
  isLoading: boolean;
  reEstimate: (newSigner: RawPkh) => Promise<void>;
}) => {
  const form = useTypedAppFormContext({
    defaultValues: { signer: "" as RawPkh },
  });

  return (
    <form.AppField
      name="signer"
      validators={{
        onMount: ({ value }) => validateAddress(value),
        onChange: ({ value }) => validateAddress(value),
      }}
    >
      {() => (
        <FormControl marginTop="24px" data-testid="signer-selector">
          <AvailableSignersAutocomplete
            account={sender}
            isLoading={isLoading}
            keepValid
            label="Select Proposer"
            onUpdate={reEstimate}
          />
        </FormControl>
      )}
    </form.AppField>
  );
};

export const OperationSignerSelector = ({
  sender,
  operationType,
  isLoading,
  reEstimate,
}: {
  sender: Account;
  operationType: AccountOperations["type"];
  isLoading: boolean;
  reEstimate: (newSigner: RawPkh) => Promise<void>;
}) => {
  switch (operationType) {
    case "proposal":
      return <SignerField isLoading={isLoading} reEstimate={reEstimate} sender={sender} />;
    case "implicit":
      return null;
  }
};
