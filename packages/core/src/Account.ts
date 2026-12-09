import { type Curves } from "@taquito/signer";
import { type IDP } from "@maroni/social-auth";
import {
  type AccountCurve,
  type BigmapId,
  type ContractAddress,
  type ImplicitAddress,
} from "@maroni/tezos";

export type SocialAccount = {
  label: string;
  type: "social";
  idp: IDP;
  address: ImplicitAddress;
  pk: string;
  /**
   * When the user confirmed saving this account's secret key outside the wallet (ISO 8601).
   * Absent until they do. The key itself is never stored.
   */
  backedUpAt?: string | undefined;
};

export type MnemonicAccount = {
  label: string;
  curve: Curves;
  derivationPath: string;
  derivationPathTemplate: string;
  type: "mnemonic";
  seedFingerPrint: string;
  address: ImplicitAddress;
  pk: string;
  isVerified: boolean;
};

export type LedgerAccount = {
  label: string;
  curve: Curves;
  derivationPath: string;
  derivationPathTemplate: string | undefined;
  type: "ledger";
  address: ImplicitAddress;
  pk: string;
};

export type SecretKeyAccount = {
  label: string;
  curve: AccountCurve;
  type: "secret_key";
  address: ImplicitAddress;
  pk: string;
  proof?: string | undefined;
};

export type MultisigAccount = {
  type: "multisig";
  label: string;
  address: ContractAddress;
  threshold: number;
  signers: ImplicitAddress[];
  pendingOperationsBigmapId: BigmapId;
};

export type ImplicitAccount = MnemonicAccount | SocialAccount | LedgerAccount | SecretKeyAccount;

export type Account = ImplicitAccount | MultisigAccount;

export type AccountType = Account["type"];

export const DEFAULT_ACCOUNT_LABEL = "Account";
