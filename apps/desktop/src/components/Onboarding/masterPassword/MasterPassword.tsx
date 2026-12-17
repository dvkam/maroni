import { confirmAccountSave } from "../../../vault/saveAccount";
import { useToast } from "@maroni/components/ui";
import {
  type CheckPassword,
  useAsyncActionHandler,
  useIsPasswordSet,
  useRestoreFromMnemonic,
  useRestoreFromSecretKey,
  useValidateMasterPassword,
} from "@maroni/state";
import { CustomError } from "@maroni/utils";

import { vault } from "../../../vault/appVault";
import { type MasterPasswordStep } from "../OnboardingStep";
import { EnterAndConfirmPassword, type NewPasswordCopy } from "./password/EnterAndConfirmPassword";
import { EnterPassword } from "./password/EnterPassword";

// A new password is not checked against anything.
const uncheckedPassword: CheckPassword = async submission => submission();

export const MasterPassword = ({
  account,
  onClose,
  onVerify,
  newPasswordCopy,
}: {
  account?: MasterPasswordStep["account"];
  onClose?: () => void;
  /** Runs with the password once it is verified, or chosen where the wallet has none. */
  onVerify?: (password: string) => Promise<void> | void;
  /** What the form says when the wallet has no password and one is chosen. */
  newPasswordCopy?: NewPasswordCopy;
}) => {
  const restoreFromMnemonic = useRestoreFromMnemonic();
  const restoreFromSecretKey = useRestoreFromSecretKey();
  const validateMasterPassword = useValidateMasterPassword();
  const passwordHasBeenSet = useIsPasswordSet();

  const { isLoading, handleAsyncAction } = useAsyncActionHandler();
  const toast = useToast();

  const handleSubmit = (password: string, checkPassword: CheckPassword = uncheckedPassword) =>
    handleAsyncAction(async () => {
      await checkPassword(async () => validateMasterPassword?.(password));
      if (!passwordHasBeenSet) {
        // A new wallet's password: its key is made now, and the first account added below, or on
        // the step this leads to, starts storing the wallet encrypted (../../../vault/vault.ts).
        await vault.create(password);
      }

      if (onVerify) {
        return onVerify(password);
      }

      if (!account) {
        throw new CustomError("No account data provided.");
      }

      switch (account.type) {
        case "secret_key":
          await restoreFromSecretKey(account.secretKey, password, account.label);
          break;
        case "mnemonic":
          await restoreFromMnemonic({
            ...account,
            password,
            curve: "ed25519", // TODO: add support for other curves
          });
      }
      await confirmAccountSave();
      toast({ description: "Account successfully created!", status: "success" });
      onClose?.();
    });

  if (passwordHasBeenSet) {
    return <EnterPassword isLoading={isLoading} onSubmit={handleSubmit} />;
  }
  return (
    <EnterAndConfirmPassword
      isLoading={isLoading}
      onSubmit={handleSubmit}
      {...(newPasswordCopy === undefined ? {} : { copy: newPasswordCopy })}
    />
  );
};
