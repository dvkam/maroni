import { type ImplicitAccount, type SocialAccount, withTimeout } from "@maroni/core";
import { type EncryptedData, decrypt } from "@maroni/crypto";
import { type IDP, forIDP } from "@maroni/social-auth";
import { getPublicKeyPairFromSk } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { type BackupCredentials, type BackupLoginAccount } from "./backup";
import { useAppSelector } from "./useAppSelector";
import { useAsyncActionHandler } from "./useAsyncActionHandler";

const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes from login
const LOGIN_TIMEOUT = 1000 * 60; // 1 minute;

const isEncryptedData = (value: unknown): value is EncryptedData =>
  typeof value === "object" &&
  value !== null &&
  "iv" in value &&
  "salt" in value &&
  "data" in value;

const parseEncryptedRecord = (raw: string): Record<string, EncryptedData> => {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) {
    return {};
  }
  const result: Record<string, EncryptedData> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (isEncryptedData(value)) {
      result[key] = value;
    }
  }
  return result;
};

const isOnboarded = () => !!localStorage.getItem("user_requirements_nonce");

const setupSessionTimeout = () => {
  try {
    const timeoutId = window.setTimeout(() => {
      sessionStorage.clear();
    }, SESSION_TIMEOUT);

    // Store timeout ID in case we need to clear it
    sessionStorage.setItem("sessionTimeoutId", String(timeoutId));
  } catch (error) {
    console.error("Failed to setup session timeout:", error);
  }
};

export const useHandleSession = () => {
  const isSessionActive = useAppSelector(state => !!state.accounts.current);

  return { setupSessionTimeout, isSessionActive, isOnboarded };
};

export const clearSessionKey = () => {
  localStorage.removeItem("user_requirements_nonce");
  window.location.reload();
};

const useLoginWithPassword = (
  defaultAccount: BackupLoginAccount | null,
  setupPersistence: (key: string) => void | Promise<void>
) => {
  const { isLoading, handleAsyncActionUnsafe } = useAsyncActionHandler();

  // login function throws an error so the caller needs to handle it or wrap it in handleAsyncAction
  const login = async (accounts: BackupCredentials, data: { password: string }) =>
    handleAsyncActionUnsafe(async () => {
      if (defaultAccount?.type === "mnemonic") {
        const mnemonic = parseEncryptedRecord(accounts.seedPhrases)[defaultAccount.seedFingerPrint];
        if (!mnemonic) {
          throw new Error("Missing encrypted mnemonic for default account");
        }

        const result = await decrypt(mnemonic, data.password);
        await setupPersistence(result);
      } else if (defaultAccount?.type === "secret_key") {
        const secretKey = parseEncryptedRecord(accounts.secretKeys)[defaultAccount.address.pkh];
        if (!secretKey) {
          throw new Error("Missing encrypted secret key for default account");
        }

        const result = await decrypt(secretKey, data.password);
        await setupPersistence(result);
      }
    });

  return { isLoading, login };
};

const useLoginWithSocial = (
  defaultAccount: Extract<BackupLoginAccount, { type: "social" }> | null,
  setupPersistence: (key: string) => void | Promise<void>
) => {
  const { isLoading, handleAsyncAction } = useAsyncActionHandler();

  const login = async (idp: IDP) =>
    handleAsyncAction(
      async () => {
        const { secretKey } = await withTimeout(
          async () => forIDP(idp).getCredentials(),
          LOGIN_TIMEOUT
        );
        const publicKey = await getPublicKeyPairFromSk(secretKey);

        if (publicKey.pkh !== defaultAccount?.address.pkh) {
          throw new CustomError(
            "The selected social account doesn't match your default wallet account which was used in this backup. Please make sure you're using the same account."
          );
        }

        await setupPersistence(secretKey);
      },
      { title: "Social login failed" }
    );

  return { isLoading, login };
};

type PasswordLoginFn = (accounts: BackupCredentials, data: { password: string }) => Promise<void>;
type SocialLoginFn = () => Promise<void>;

type LoginFn<T> = T extends SocialAccount ? SocialLoginFn : PasswordLoginFn;

export const useLoginToWallet = (
  defaultAccount: BackupLoginAccount | null,
  setupPersistence: (key: string) => void | Promise<void>
) => {
  const { isLoading: isLoadingWithPassword, login: loginWithPassword } = useLoginWithPassword(
    defaultAccount,
    setupPersistence
  );
  const isSocialAccount = defaultAccount?.type === "social";
  const { isLoading: isLoadingWithSocial, login: loginWithSocial } = useLoginWithSocial(
    isSocialAccount ? defaultAccount : null,
    setupPersistence
  );

  function handleLogin<T extends ImplicitAccount>(): LoginFn<T>;
  function handleLogin(): SocialLoginFn | PasswordLoginFn {
    return isSocialAccount ? async () => loginWithSocial(defaultAccount.idp) : loginWithPassword;
  }

  return {
    isLoading: isSocialAccount ? isLoadingWithSocial : isLoadingWithPassword,
    handleLogin,
  };
};

export const clearStorage = () => {
  localStorage.removeItem("persist:accounts");
  localStorage.removeItem("persist:root");
  localStorage.removeItem("user_requirements_nonce");
};

export const clearStorageWithReload = () => {
  clearStorage();
  location.reload();
};
