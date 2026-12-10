import { useAllAccounts, useContactsForSelectedNetwork } from "@maroni/state";

import { AddressAutocomplete } from "./AddressAutocomplete";
import { type BaseProps } from "./BaseProps";

export const KnownAccountsAutocomplete = (props: BaseProps) => {
  const contacts = useContactsForSelectedNetwork();

  const accounts = useAllAccounts().map(account => ({
    name: account.label,
    pkh: account.address.pkh,
  }));

  return <AddressAutocomplete {...props} contacts={contacts.concat(accounts)} />;
};
