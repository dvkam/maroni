import { type Contact } from "@maroni/core";
import { isAddressValid, isValidContractPkh, isValidImplicitPkh } from "@maroni/tezos";

import { useGetOwnedAccountSafe } from "./getAccountData";
import { useSelectedNetwork } from "./network";
import { useAppSelector } from "./useAppSelector";

export const useAllContacts = () => useAppSelector(s => s.contacts);

const useContactsForNetwork = (includeUnverified: boolean) => {
  const network = useSelectedNetwork();
  const allContacts = useAllContacts();

  return Object.values(allContacts).filter(
    contact =>
      isValidImplicitPkh(contact.pkh) ||
      contact.network === network.name ||
      (includeUnverified && contact.network === undefined && isValidContractPkh(contact.pkh))
  );
};

export const useContactsForSelectedNetwork = (): Contact[] => useContactsForNetwork(false);

export const useSortedContacts = () =>
  useContactsForNetwork(true).toSorted((a, b) => a.name.localeCompare(b.name));

export const useAddressExistsInContacts = () => {
  const contacts = useAllContacts();
  return (pkh: string) => pkh in contacts;
};

export const useGetContactName = () => {
  const contacts = useAllContacts();

  return (pkh: string) => contacts[pkh]?.name;
};

export const useValidateNewContactPkh = () => {
  const addressExistsInContacts = useAddressExistsInContacts();
  const getAccount = useGetOwnedAccountSafe();

  return (pkh: string) => {
    if (!isAddressValid(pkh)) {
      return "Invalid address";
    }
    if (getAccount(pkh)) {
      return "Address is already used in accounts";
    }
    return !addressExistsInContacts(pkh) || "Address is already registered";
  };
};
