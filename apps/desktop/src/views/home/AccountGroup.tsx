import { Box, Center, Heading } from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type Account, getAccountGroupLabel } from "@maroni/core";
import { useImplicitAccounts, useRemoveMnemonic, useRemoveNonMnemonic } from "@maroni/state";
import { CustomError } from "@maroni/utils";

import { AccountGroupPopover } from "./AccountGroupPopover";
import { DeriveMnemonicAccountModal } from "./DeriveMnemonicAccountModal";
import { AccountTile } from "../../components/AccountTile/AccountTile";
import { ConfirmationModal } from "../../components/ConfirmationModal";

export const AccountGroup = ({
  groupLabel,
  accounts,
}: {
  accounts: Account[];
  groupLabel: string;
}) => {
  const first = accounts[0];
  const { openWith, onClose } = useDynamicModalContext();
  const removeMnemonic = useRemoveMnemonic();
  const removeNonMnemonic = useRemoveNonMnemonic();
  const isLastImplicitAccounts = useImplicitAccounts().length === accounts.length;

  if (!first) {
    return null;
  }

  const isMultisig = first.type === "multisig";
  const isMnemonic = first.type === "mnemonic";

  const title = "Remove All Accounts";
  let description: string;
  let buttonLabel = "Remove All";

  const label = getAccountGroupLabel(first);
  if (isLastImplicitAccounts) {
    description =
      "Removing all your accounts will off-board you from Maroni. " +
      "This will remove or reset all customized settings to their defaults. " +
      "Personal data (including saved contacts, password and accounts) won't be affected.";
    buttonLabel = "Remove & Off-board";
  } else if (isMnemonic) {
    description = `Are you sure you want to remove all accounts derived from ${label}?`;
  } else {
    description = `Are you sure you want to remove all of your ${label}?`;
  }

  const onRemove = () =>
    openWith(
      <ConfirmationModal
        buttonLabel={buttonLabel}
        description={description}
        onSubmit={() => {
          if (isMnemonic) {
            removeMnemonic(first.seedFingerPrint);
          } else if (!isMultisig) {
            removeNonMnemonic(first.type);
          }
          onClose();
        }}
        title={title}
      />
    );

  const onDerive = () => {
    if (!isMnemonic) {
      throw new CustomError("Can't derive a non mnemonic account!");
    }
    return openWith(
      <DeriveMnemonicAccountModal fingerPrint={first.seedFingerPrint} onDone={onClose} />
    );
  };

  return (
    <Box data-testid={`account-group-${groupLabel}`}>
      <Center justifyContent="space-between" marginTop="24px" marginBottom="16px">
        <Heading data-testid="group-title" size="md">
          {groupLabel}
        </Heading>

        {!isMultisig && (
          <AccountGroupPopover
            {...(isMnemonic
              ? {
                  onCreate: () => {
                    void onDerive();
                  },
                }
              : {})}
            onRemove={onRemove}
          />
        )}
      </Center>

      {accounts.map(account => (
        <Box key={account.address.pkh} marginBottom="16px">
          <AccountTile account={account} />
        </Box>
      ))}
    </Box>
  );
};
