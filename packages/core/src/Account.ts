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
  /**
   * Who the provider says signed in: the email address, or the name when the provider gives no
   * email. Kept apart from the label so that renaming the account does not lose it. Absent for
   * accounts added before it was recorded, until their next sign-in.
   */
  signInIdentity?: string | undefined;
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

const nonBlank = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed === "" ? undefined : trimmed;
};

/**
 * The identity to record from a social sign-in. The provider's user id is left out: for X and
 * Facebook it is an opaque number that means nothing to the user.
 */
export const getSignInIdentity = ({
  email,
  name,
}: {
  email?: string | undefined;
  name?: string | undefined;
}): string | undefined => nonBlank(email) ?? nonBlank(name);
