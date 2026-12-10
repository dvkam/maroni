import { useContactsForSelectedNetwork, useImplicitAccounts } from "@maroni/state";

import { AddressAutocomplete } from "./AddressAutocomplete";
import { type BaseProps } from "./BaseProps";

export const KnownAccountsAutocomplete = <
  T extends Record<string, unknown> = Record<string, unknown>,
  U extends Extract<keyof T, string> | string = string,
>(
  props: BaseProps<T, U>
) => {
  const contacts = useContactsForSelectedNetwork();

  const accounts = useImplicitAccounts().map(account => ({
    name: account.label,
    pkh: account.address.pkh,
  }));

  return <AddressAutocomplete {...props} contacts={contacts.concat(accounts)} />;
};
