import { confirmAccountSave } from "../../../utils/store";
import { type Curves } from "@taquito/signer";
import { useDynamicModalContext } from "@maroni/components";
import { DEFAULT_ACCOUNT_LABEL, type MnemonicAccount } from "@maroni/core";
import {
  type CheckPassword,
  accountsActions,
  useAppDispatch,
  useAsyncActionHandler,
  useDeriveMnemonicAccount,
} from "@maroni/state";
import { useCustomToast } from "@maroni/utils";

import { trackAccountEvent } from "../../../utils/analytics";
import { MasterPasswordModal } from "../../MasterPasswordModal";
import { NameAccountModal } from "../../NameAccountModal";

type DeriveMnemonicAccountModalProps = {
  account: MnemonicAccount;
};

export const DeriveMnemonicAccountModal = ({ account }: DeriveMnemonicAccountModalProps) => {
  const { onClose, openWith } = useDynamicModalContext();

  const { handleAsyncAction } = useAsyncActionHandler();
  const deriveMnemonicAccount = useDeriveMnemonicAccount();
  const dispatch = useAppDispatch();
  const toast = useCustomToast();

  const handleNameSubmit = ({
    accountName,
    derivationPath,
    curve,
  }: {
    accountName: string;
    derivationPath?: string;
    curve?: Curves;
  }) => {
    const handlePasswordSubmit = (password: string | undefined, checkPassword: CheckPassword) =>
      handleAsyncAction(
        async () => {
          trackAccountEvent("submit_account_derivation");

          const newAccount = await checkPassword(async () =>
            deriveMnemonicAccount({
              fingerPrint: account.seedFingerPrint,
              password: password || "",
              label: accountName.trim() || DEFAULT_ACCOUNT_LABEL,
              ...(derivationPath !== undefined ? { derivationPath } : {}),
              ...(curve !== undefined ? { curve } : {}),
            })
          );

          await confirmAccountSave();
          dispatch(accountsActions.setCurrent(newAccount.address.pkh));
          toast({
            description: `New account created! Successfully derived account from ${account.seedFingerPrint}`,
          });

          onClose();
        },
        { title: "Failed to derive new account" }
      );

    return openWith(<MasterPasswordModal onSubmit={handlePasswordSubmit} />);
  };

  return (
    <NameAccountModal
      onSubmit={handleNameSubmit}
      subtitle={`Name the new account derived from seedphrase ${account.seedFingerPrint}`}
      withAdvancedSettings
    />
  );
};
