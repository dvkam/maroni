import { useDynamicModalContext } from "@maroni/components";
import { type LedgerAccount, type SecretKeyAccount, type SocialAccount } from "@maroni/core";
import { logout, useAppSelector, useRemoveAccount } from "@maroni/state";
import { type ReactNode } from "react";

import { RemoveSocialAccountWithoutBackup } from "./RemoveSocialAccountWithoutBackup";
import { persistor } from "../../utils/persistor";
import { signOutOfTab } from "../../utils/sessionExpiry";
import { ConfirmationModal } from "../ConfirmationModal";
import { needsKeyBackup, useLatestAccount } from "../SocialKeyBackup";

type RemoveAccountModalProps = {
  account: SocialAccount | LedgerAccount | SecretKeyAccount;
};

/**
 * Signs out: removes the wallet from this browser and leaves for the welcome screen. This tab's
 * session ends first, so nothing of it is written after the wallet is gone, and the page leaves
 * also when removing the wallet fails or hangs; a session that is already ending is left to end.
 */
export const handleRemoveDefaultAccount = async () => {
  const opened = persistor;
  if (opened) {
    await signOutOfTab(async () => logout(opened));
  }
};

export const getRemoveDefaultAccountDescription = (type: string): ReactNode => {
  const isMnemonic = type.toLowerCase().includes("seedphrase");
  return (
    <>
      {"Removing your default account will off-board you from Maroni.\n\n" +
        "This will remove all personal data (including saved contacts, password and accounts) from your device. \n\n" +
        "Backup your data before proceeding."}
      {isMnemonic && (
        <>
          {"\n\n"}
          <b>
            Make sure your mnemonic phrase is securely saved. Losing this phrase could result in
            permanent loss of access to your data.
          </b>
        </>
      )}
    </>
  );
};

export const RemoveAccountModal = ({ account: openedWith }: RemoveAccountModalProps) => {
  const account = useLatestAccount(openedWith);
  const isDefaultAccount = useAppSelector(
    state => state.accounts.defaultAccount?.address.pkh === account.address.pkh
  );
  const { goBack, onClose } = useDynamicModalContext();
  const removeAccount = useRemoveAccount();
  let description: ReactNode =
    "Are you sure you want to remove this account? You will need to manually import it again.";
  let buttonLabel = "Remove";

  if (isDefaultAccount) {
    description = getRemoveDefaultAccountDescription(account.type);
    buttonLabel = "Remove & off-board";
  }

  const handleRemoveAccount = async (
    isDefaultAccount: boolean,
    account: SocialAccount | LedgerAccount | SecretKeyAccount
  ) => {
    if (isDefaultAccount) {
      await handleRemoveDefaultAccount();
    } else {
      removeAccount(account);
      onClose();
      goBack();
    }
  };

  const onSubmit = async () => await handleRemoveAccount(isDefaultAccount, account);

  if (needsKeyBackup(account)) {
    return (
      <RemoveSocialAccountWithoutBackup
        account={account}
        offBoardNote={isDefaultAccount ? description : undefined}
        removeLabel={isDefaultAccount ? "Remove anyway & off-board" : "Remove anyway"}
        onRemove={async () => {
          await onSubmit();
          if (isDefaultAccount) {
            onClose();
          }
        }}
      />
    );
  }

  return (
    <ConfirmationModal
      buttonLabel={buttonLabel}
      closeOnSubmit={isDefaultAccount}
      description={description}
      onSubmit={onSubmit}
      title="Remove account"
    />
  );
};
