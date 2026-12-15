import { type ImplicitAccount, type SocialAccount, withTimeout } from "@maroni/core";
import { type EncryptedData, PASSWORD_ATTEMPTS_STORAGE_KEY, decrypt } from "@maroni/crypto";
import { type IDP } from "@maroni/social-auth";
import { getPublicKeyPairFromSk } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";
import { useState } from "react";

import { type BackupCredentials, type BackupLoginAccount } from "./backup";
import { useAppSelector } from "./useAppSelector";
import { useAsyncActionHandler } from "./useAsyncActionHandler";
import { PASSWORD_CHANGE_KEY } from "../persistence/sharedSecrets";
import { LAST_USE_KEY, SESSION_GENERATION_KEY } from "../session/idleLock";
import {
  LEGACY_ACCOUNTS_KEY,
  LEGACY_ROOT_KEY,
  WEB_ACCOUNTS_KEY,
  WEB_ROOT_KEY,
} from "../persistence/webLayout";
import { NONCE_NAME, WRAPPED_NONCE_KEY, hasStoredNonce } from "../utils/localEncryptionKey";
import { PASSKEY_UNLOCK_GENERATION_KEY, removePasskeyUnlock } from "../utils/passkeyUnlockStorage";
import { withBackupFilePassword, withPasswordAttempt } from "../utils/passwordAttempts";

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

// A stored key without an accounts record is what a first save that failed leaves behind. Nothing
// on the lock screen can open it, so such a browser starts at the welcome screen, and the next
// setup replaces the key (unlockOrCreateUserNonceWithWrap).
const isOnboarded = () =>
  hasStoredNonce() &&
  [WEB_ACCOUNTS_KEY, LEGACY_ACCOUNTS_KEY].some(key => localStorage.getItem(key) !== null);

/**
 * The stored accounts record of the web client, as text, for the screens that run before the
 * wallet is unlocked. Its `defaultAccount`, `seedPhrases` and `secretKeys` fields are readable
 * without the nonce in both layouts. The current layout wins; the older one is only there
 * until the first login has moved it over.
 */
export const readStoredAccountsRecord = (): string | null => {
  for (const key of [WEB_ACCOUNTS_KEY, LEGACY_ACCOUNTS_KEY]) {
    const record = localStorage.getItem(key);
    if (record !== null && record !== "") {
      return record;
    }
  }
  return null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The encrypted secret the lock screen checks the password against, as the stored wallet has it
 * now: the default account's seed phrase or secret key, read from the stored accounts record as
 * the lock screen reads it. A tab that has not noticed a password change made in another tab
 * still holds the older copy in memory; this is the one the current password opens. Null when
 * the record has no such secret.
 */
export const readStoredPasswordSecret = (): EncryptedData | null => {
  const record = readStoredAccountsRecord();
  if (record === null) {
    return null;
  }
  try {
    const accounts: unknown = JSON.parse(record);
    if (!isRecord(accounts) || typeof accounts["defaultAccount"] !== "string") {
      return null;
    }
    const account: unknown = JSON.parse(accounts["defaultAccount"]);
    if (!isRecord(account)) {
      return null;
    }
    const { type, seedFingerPrint, address } = account;
    const { seedPhrases, secretKeys } = accounts;
    if (type === "mnemonic" && typeof seedFingerPrint === "string") {
      return typeof seedPhrases === "string"
        ? (parseEncryptedRecord(seedPhrases)[seedFingerPrint] ?? null)
        : null;
    }
    if (type === "secret_key" && isRecord(address) && typeof address["pkh"] === "string") {
      return typeof secretKeys === "string"
        ? (parseEncryptedRecord(secretKeys)[address["pkh"]] ?? null)
        : null;
    }
    return null;
  } catch {
    return null;
  }
};

export const useHandleSession = () => {
  const isSessionActive = useAppSelector(state => !!state.accounts.current);

  return { isSessionActive, isOnboarded };
};

export const clearSessionKey = () => {
  localStorage.removeItem(WRAPPED_NONCE_KEY);
  localStorage.removeItem(NONCE_NAME);
  // Passkey unlock opens the key removed here.
  removePasskeyUnlock();
  window.location.reload();
};

/**
 * What a password login opens: the wallet stored in this browser, whose wrong passwords count
 * towards its waits, or a backup file, whose password is checked without touching that count
 * (see `withBackupFilePassword`).
 */
export type LoginPasswordSource = "storedWallet" | "backupFile";

const useLoginWithPassword = (
  defaultAccount: BackupLoginAccount | null,
  setupPersistence: (key: string) => void | Promise<void>,
  passwordSource: LoginPasswordSource
) => {
  const [isLoading, setIsLoading] = useState(false);
  const checkPassword =
    passwordSource === "backupFile" ? withBackupFilePassword : withPasswordAttempt;

  // The login throws, and shows nothing itself: the caller decides where a wrong password is
  // said, and wraps the login in handleAsyncAction for any other failure.
  const login = async (accounts: BackupCredentials, data: { password: string }) => {
    setIsLoading(true);
    try {
      if (defaultAccount?.type === "mnemonic") {
        const mnemonic = parseEncryptedRecord(accounts.seedPhrases)[defaultAccount.seedFingerPrint];
        if (!mnemonic) {
          throw new CustomError("Missing encrypted mnemonic for default account");
        }

        const result = await checkPassword(async () => decrypt(mnemonic, data.password));
        await setupPersistence(result);
      } else if (defaultAccount?.type === "secret_key") {
        const secretKey = parseEncryptedRecord(accounts.secretKeys)[defaultAccount.address.pkh];
        if (!secretKey) {
          throw new CustomError("Missing encrypted secret key for default account");
        }

        const result = await checkPassword(async () => decrypt(secretKey, data.password));
        await setupPersistence(result);
      }
    } finally {
      setIsLoading(false);
    }
  };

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
        const { forIDP } = await import("@maroni/social-auth");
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
  setupPersistence: (key: string) => void | Promise<void>,
  passwordSource: LoginPasswordSource
) => {
  const { isLoading: isLoadingWithPassword, login: loginWithPassword } = useLoginWithPassword(
    defaultAccount,
    setupPersistence,
    passwordSource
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

// Everything the web client stores about a wallet, in the current and in the older layout. The
// passkey unlock of it is removed on its own first (removePasskeyUnlock), so that the passkey
// manager is told; its generation marker goes with the rest. Removing the session ends it in every
// other tab (../session/idleLock.ts).
const WALLET_STORAGE_KEYS = [
  WEB_ACCOUNTS_KEY,
  WEB_ROOT_KEY,
  WRAPPED_NONCE_KEY,
  LEGACY_ACCOUNTS_KEY,
  LEGACY_ROOT_KEY,
  NONCE_NAME,
  PASSKEY_UNLOCK_GENERATION_KEY,
  PASSWORD_CHANGE_KEY,
  SESSION_GENERATION_KEY,
  LAST_USE_KEY,
];

export const clearStorage = () => {
  removePasskeyUnlock();
  for (const key of WALLET_STORAGE_KEYS) {
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}:unreadable`);
  }
  // The count of wrong passwords belongs to the wallet being removed.
  localStorage.removeItem(PASSWORD_ATTEMPTS_STORAGE_KEY);
};

export const clearStorageWithReload = () => {
  clearStorage();
  location.reload();
};
