import { ChevronDownIcon } from "@chakra-ui/icons";
import { Box, Button, Center, Menu, MenuButton, Wrap } from "@chakra-ui/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type Account } from "@umami/core";
import { useAllAccounts } from "@umami/state";
import { useEffect, useState } from "react";

import { AccountListDisplay } from "./AccountSelector/AccountListDisplay";
import { AddressPill } from "./AddressPill/AddressPill";

export const useAccountsFilter = () => {
  const allAccounts = useAllAccounts();
  // since useAllAccounts always keeps creating new array objects
  // it's needed to ensure that we always return the same object
  const [cachedAllAccounts] = useState(allAccounts);
  const { accounts: searchAccounts } = useSearch({ from: "__root__" });
  const navigate = useNavigate();
  const selectedAddresses = searchAccounts ?? [];
  const [isEmpty, setIsEmpty] = useState(selectedAddresses.length === 0);
  const [selectedAccounts, setSelectedAccounts] = useState<Account[]>(
    allAccounts.filter(acc => selectedAddresses.includes(acc.address.pkh))
  );
  const selectedPkhs = new Set(selectedAccounts.map(acc => acc.address.pkh));
  const selectableAccounts = allAccounts.filter(acc => !selectedPkhs.has(acc.address.pkh));
  const alreadySelectedAll = selectedAccounts.length === allAccounts.length;

  useEffect(() => {
    const accounts = selectedAccounts.map(acc => acc.address.pkh);
    const currentAccounts = searchAccounts ?? [];
    const isSame =
      accounts.length === currentAccounts.length &&
      accounts.every((pkh, idx) => pkh === currentAccounts[idx]);

    if (isSame) {
      return;
    }

    void navigate({
      to: ".",
      replace: true,
      search: prev => {
        if (accounts.length === 0) {
          const { accounts: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, accounts };
      },
    });
  }, [selectedAccounts, searchAccounts, navigate]);

  return {
    selectedAccounts: isEmpty ? cachedAllAccounts : selectedAccounts,
    accountsFilter: (
      <Center>
        <Box alignSelf="flex-start">
          <Menu>
            <MenuButton
              as={Button}
              maxHeight="26px"
              paddingLeft={0}
              fontWeight="normal"
              _hover={{ bg: "none" }}
              _active={{ bg: "none" }}
              data-testid="account-filter"
              isDisabled={alreadySelectedAll}
              marginY="16px"
              rightIcon=<ChevronDownIcon />
              variant="ghost"
            >
              Filter by Account
            </MenuButton>
            <AccountListDisplay
              accounts={selectableAccounts}
              onSelect={account => {
                setIsEmpty(false);
                setSelectedAccounts(accounts => [...accounts, account]);
              }}
            />
          </Menu>
        </Box>
        <Wrap width="100%">
          {selectedAccounts.map(account => (
            <AddressPill
              key={account.address.pkh}
              address={account.address}
              data-testid="account-pill"
              onRemove={() => {
                // it's about to get empty
                setIsEmpty(selectedAccounts.length === 1);
                setSelectedAccounts(accounts =>
                  accounts.filter(acc => acc.address.pkh !== account.address.pkh)
                );
              }}
            />
          ))}
        </Wrap>
      </Center>
    ),
  };
};
