import { type ImplicitAccount } from "@maroni/core";
import { type EncryptedData } from "@maroni/crypto";
import { type RawPkh } from "@maroni/tezos";

export type AccountsState = {
  items: ImplicitAccount[];
  //TODO: Rename to encryptedMnemonics
  seedPhrases: Record<string, EncryptedData | undefined>;
  secretKeys: Record<RawPkh, EncryptedData | undefined>;
  current?: RawPkh | undefined;
  defaultAccount?: ImplicitAccount;
  password?: string;
  alerts: {
    isSocialLoginWarningShown: boolean;
    isExtensionsWarningShown: boolean;
  };
};
