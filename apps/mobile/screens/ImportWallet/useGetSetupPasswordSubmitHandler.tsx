import { type Curves } from "@taquito/signer";
import { DEFAULT_ACCOUNT_LABEL, type MnemonicAccount } from "@maroni/core";
import {
  accountsActions,
  generate24WordMnemonic,
  useAppDispatch,
  useAsyncActionHandler,
  useCurrentAccount,
  useGetDecryptedMnemonic,
  useGetNextAvailableAccountLabels,
  useRestoreFromMnemonic,
  useRestoreFromSecretKey,
} from "@maroni/state";
import { decryptSecretKey } from "@maroni/tezos";

export type Mode = "mnemonic" | "secret_key" | "new_mnemonic" | "verification" | "add_account";

export type SetupPasswordFormValues = {
  password: string;
  curve?: Curves;
  derivationPath?: string;
};

export type SetupPasswordAllFormValues = {
  secretKey?: string;
  secretKeyPassword?: string;
  mnemonic?: { val: string }[];
  accountName?: string;
};
const useGetSecretKeyHandler = () => {
  const restoreFromSecretKey = useRestoreFromSecretKey();

  return async (password: string, allFormValues: SetupPasswordAllFormValues) => {
    const secretKey = await decryptSecretKey(
      allFormValues.secretKey ?? "",
      allFormValues.secretKeyPassword ?? ""
    );
    await restoreFromSecretKey(secretKey, password, DEFAULT_ACCOUNT_LABEL);
  };
};

const useGetMnemonicHandler = () => {
  const restoreFromMnemonic = useRestoreFromMnemonic();
  const getNextAvailableAccountLabels = useGetNextAvailableAccountLabels();
  const dispatch = useAppDispatch();

  const label = getNextAvailableAccountLabels(DEFAULT_ACCOUNT_LABEL)[0];

  return async (
    { password, curve = "ed25519", derivationPath = "" }: SetupPasswordFormValues,
    allFormValues: SetupPasswordAllFormValues,
    isNewMnemonic: boolean
  ) => {
    const mnemonic = isNewMnemonic
      ? await generate24WordMnemonic()
      : (allFormValues.mnemonic ?? []).map(({ val }) => val).join(" ");

    const accounts = await restoreFromMnemonic({
      mnemonic,
      password,
      derivationPathTemplate: derivationPath,
      label: allFormValues.accountName || label || "Account",
      curve,
      isVerified: !isNewMnemonic,
    });

    const firstAccount = accounts[0];
    if (isNewMnemonic && firstAccount) {
      dispatch(accountsActions.setPassword(password));
      dispatch(accountsActions.setCurrent(firstAccount.address.pkh));
    }
  };
};

const useGetVerificationHandler = () => {
  const getDecryptedMnemonic = useGetDecryptedMnemonic();
  const currentAccount = useCurrentAccount();

  return async (password: string) => {
    const mnemonic = await getDecryptedMnemonic(currentAccount as MnemonicAccount, password);
    // return openWith(<ImportantNoticeModal mnemonic={mnemonic} />, { size: "xl" });
    console.log("mnemonic", mnemonic);
  };
};

export const useGetSetupPasswordSubmitHandler = (mode: Mode) => {
  const { handleAsyncAction, isLoading } = useAsyncActionHandler();
  // TODO: turn on password validation
  // const checkPassword = useValidateMasterPassword();

  const handleVerify = useGetVerificationHandler();
  const handleSecretKey = useGetSecretKeyHandler();
  const handleMnemonic = useGetMnemonicHandler();

  const isNewMnemonic = mode === "new_mnemonic" || mode === "add_account";

  return {
    onSubmit: (formValues: SetupPasswordFormValues, allFormValues: SetupPasswordAllFormValues) =>
      handleAsyncAction(async () => {
        const { password } = formValues;
        // TODO: turn on password validation
        // await checkPassword?.(password);

        switch (mode) {
          case "secret_key": {
            await handleSecretKey(password, allFormValues);
            break;
          }
          case "mnemonic":
          case "new_mnemonic":
          case "add_account": {
            await handleMnemonic(formValues, allFormValues, isNewMnemonic);
            break;
          }
          case "verification": {
            return handleVerify(password);
          }
        }
      }),
    isLoading,
  };
};
