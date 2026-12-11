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

import { type MasterPasswordStep } from "../OnboardingStep";
import { EnterAndConfirmPassword } from "./password/EnterAndConfirmPassword";
import { EnterPassword } from "./password/EnterPassword";

// A new password is not checked against anything.
const uncheckedPassword: CheckPassword = async submission => submission();

export const MasterPassword = ({
  account,
  onClose,
  onVerify,
}: {
  account?: MasterPasswordStep["account"];
  onClose?: () => void;
  onVerify?: (password: string) => void;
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
      toast({ description: "Account successfully created!", status: "success" });
      onClose?.();
    });

  if (passwordHasBeenSet) {
    return <EnterPassword isLoading={isLoading} onSubmit={handleSubmit} />;
  }
  return <EnterAndConfirmPassword isLoading={isLoading} onSubmit={handleSubmit} />;
};
