import { useDynamicModalContext } from "@maroni/components";
import { DEFAULT_ACCOUNT_LABEL, type MnemonicAccount } from "@maroni/core";
import {
  type CheckPassword,
  accountsActions,
  generate24WordMnemonic,
  useAppDispatch,
  useAsyncActionHandler,
  useCurrentAccount,
  useGetDecryptedMnemonic,
  useGetNextAvailableAccountLabels,
  useRestoreFromMnemonic,
  useRestoreFromSecretKey,
  useValidateMasterPassword,
} from "@maroni/state";
import { decryptSecretKey, defaultDerivationPathTemplate } from "@maroni/tezos";

import { type FormFields, type Mode } from "./types";
import { trackAccountEvent, trackOnboardingEvent } from "../../../utils/analytics";
import { confirmAccountSave, setupPersistence } from "../../../utils/store";
import { ImportantNoticeModal } from "../VerificationFlow/ImportantNoticeModal";

const useGetSecretKeyHandler = () => {
  const { allFormValues } = useDynamicModalContext();
  const restoreFromSecretKey = useRestoreFromSecretKey();

  return async (password: string) => {
    const secretKey = await decryptSecretKey(
      allFormValues.current["secretKey"] as string,
      allFormValues.current["secretKeyPassword"] as string
    );
    await restoreFromSecretKey(secretKey, password, DEFAULT_ACCOUNT_LABEL);
    await setupPersistence(secretKey);
  };
};

const useGetMnemonicHandler = () => {
  const { allFormValues } = useDynamicModalContext();
  const restoreFromMnemonic = useRestoreFromMnemonic();
  const getNextAvailableAccountLabels = useGetNextAvailableAccountLabels();
  const dispatch = useAppDispatch();

  const label = getNextAvailableAccountLabels(DEFAULT_ACCOUNT_LABEL)[0];

  return async ({ password, curve, derivationPath }: FormFields, isNewMnemonic: boolean) => {
    const mnemonic = isNewMnemonic
      ? await generate24WordMnemonic()
      : ((allFormValues.current["mnemonic"] as { val: string }[] | undefined) ?? [])
          .map(({ val }) => val)
          .join(" ");

    const accounts = await restoreFromMnemonic({
      mnemonic,
      password,
      derivationPath,
      derivationPathTemplate: defaultDerivationPathTemplate,
      label: (allFormValues.current["accountName"] as string | undefined) || label || "Account",
      curve,
      isVerified: !isNewMnemonic,
    });

    await setupPersistence(mnemonic);
    const firstAccount = accounts[0];
    if (isNewMnemonic && firstAccount) {
      dispatch(accountsActions.setPassword(password));
      dispatch(accountsActions.setCurrent(firstAccount.address.pkh));
    }
  };
};

const useGetVerificationHandler = () => {
  const { openWith } = useDynamicModalContext();
  const getDecryptedMnemonic = useGetDecryptedMnemonic();
  const currentAccount = useCurrentAccount();

  return async (password: string) => {
    const mnemonic = await getDecryptedMnemonic(currentAccount as MnemonicAccount, password);
    return openWith(<ImportantNoticeModal mnemonic={mnemonic} />, { size: "xl" });
  };
};

export const useGetSetupPasswordSubmitHandler = (mode: Mode) => {
  const { onClose } = useDynamicModalContext();
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  const validateMasterPassword = useValidateMasterPassword();

  const handleVerify = useGetVerificationHandler();
  const handleSecretKey = useGetSecretKeyHandler();
  const handleMnemonic = useGetMnemonicHandler();

  const isNewMnemonic = mode === "new_mnemonic" || mode === "add_account";

  return {
    // Where a password is already set, the one typed is checked against it through
    // `checkPassword`, so that a wrong one is said at the field.
    onSubmit: (formValues: FormFields, checkPassword: CheckPassword) =>
      handleAsyncAction(async () => {
        const { password } = formValues;
        await checkPassword(async () => validateMasterPassword?.(password));

        switch (mode) {
          case "secret_key": {
            trackOnboardingEvent("create_account_with_secret_key");
            await handleSecretKey(password);
            break;
          }
          case "mnemonic":
          case "new_mnemonic":
          case "add_account": {
            if (mode === "mnemonic" || mode === "new_mnemonic") {
              trackOnboardingEvent(`create_account_with_${mode}`);
            }

            if (mode === "add_account") {
              trackAccountEvent("create_account");
            }

            await handleMnemonic(formValues, isNewMnemonic);
            break;
          }
          case "verification": {
            return checkPassword(async () => handleVerify(password));
          }
        }

        await confirmAccountSave();
        onClose();
      }),
    isLoading,
  };
};
