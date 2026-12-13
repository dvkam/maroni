import { type ImplicitAccount } from "@maroni/core";
import { type EncryptedData, type IteratedEncryptedData } from "@maroni/crypto";
import { type RawPkh } from "@maroni/tezos";

export type AccountsState = {
  items: ImplicitAccount[];
  //TODO: Rename to encryptedMnemonics
  seedPhrases: Record<string, EncryptedData | undefined>;
  secretKeys: Record<RawPkh, EncryptedData | undefined>;
  current?: RawPkh | undefined;
  defaultAccount?: ImplicitAccount;
  password?: string;
  /**
   * Desktop only: the key the stored wallet is encrypted with, wrapped with the password
   * (`WrappedStorageKey`, persistence/storageKey.ts). It opens with the same password as every
   * seed phrase and secret key. Only a payload that carries a new one replaces it; nothing removes
   * it, a reset included. The web and mobile apps never set it.
   */
  storageKey?: IteratedEncryptedData;
  alerts: {
    isSocialLoginWarningShown: boolean;
    isExtensionsWarningShown: boolean;
  };
};
