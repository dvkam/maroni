import { Text, type TextProps } from "@maroni/components/ui";
import { type ImplicitAccount } from "@maroni/core";
import { getDerivationPathNextIndex } from "@maroni/tezos";

import { useColor } from "../../styles/useColor";
import { getProviderCopy } from "../SocialKeyBackup/providers";

/** What opens the account, as a label: "Google", "Seed phrase", "Ledger", "Secret key". */
export const getAccountKind = (account: ImplicitAccount) => {
  switch (account.type) {
    case "social":
      return getProviderCopy(account.idp).label;
    case "mnemonic":
      return "Seed phrase";
    case "ledger":
      return "Ledger";
    case "secret_key":
      return "Secret key";
  }
};

/**
 * Position in the seed phrase or on the Ledger, read from the stored derivation path. Absent for a
 * custom path, which has no template to read it from.
 */
const getDerivationAccount = (path: string, template: string | undefined) => {
  const number = template ? getDerivationPathNextIndex(path, template) : NaN;
  return Number.isInteger(number) && number > 0 ? `Account ${number}` : undefined;
};

const getAccountDetail = (account: ImplicitAccount) => {
  switch (account.type) {
    case "social":
      return account.signInIdentity;
    case "mnemonic":
    case "ledger":
      return getDerivationAccount(account.derivationPath, account.derivationPathTemplate);
    case "secret_key":
      return undefined;
  }
};

/**
 * The line under an account's name that says which sign-in it belongs to:
 * "Google · dana.k@example.com", "Seed phrase · Account 1", "Secret key". Only stored data is
 * used; an older social account shows the provider alone until its next sign-in. A detail that
 * is already the account's name is not repeated: an unrenamed account shows "Google".
 */
export const getAccountDescription = (account: ImplicitAccount) => {
  const detail = getAccountDetail(account);
  const kind = getAccountKind(account);
  return detail && detail !== account.label ? `${kind} · ${detail}` : kind;
};

/** One line, cut with an ellipsis when it does not fit; the full text is in the tooltip. */
export const AccountDescription = ({
  account,
  ...props
}: { account: ImplicitAccount } & TextProps) => {
  const color = useColor();
  const description = getAccountDescription(account);

  return (
    <Text
      overflow="hidden"
      minWidth={0}
      color={color("600")}
      whiteSpace="nowrap"
      textOverflow="ellipsis"
      data-testid="account-description"
      size="sm"
      title={description}
      {...props}
    >
      {description}
    </Text>
  );
};
