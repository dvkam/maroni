import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerOverlay,
  Flex,
  useDisclosure,
} from "@maroni/components/ui";
import { useNavigate, useParams } from "@tanstack/react-router";
import { type Account, fullId } from "@maroni/core";
import { useAllNfts } from "@maroni/state";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AccountsList } from "./AccountsList";
import { SelectedAccountContext } from "./SelectedAccountContext";
import { AccountCard } from "../../components/AccountDrawer";
import { DerivationInfoButton } from "../../components/AccountDrawer/DerivationInfo";
import { CloseDrawerButton } from "../../components/CloseDrawerButton";
import { NFTDrawerBody } from "../nfts/NFTDrawerBody";

export const AccountListWithDrawer = () => {
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);

  const { ownerPkh, nftId } = useParams({ strict: false });
  const nfts = useAllNfts();
  const drawerNFT = ownerPkh && (nfts[ownerPkh] ?? []).find(nft => fullId(nft) === nftId);
  const isNFT = !!drawerNFT;

  const { isOpen, onOpen: openDrawer, onClose } = useDisclosure({ defaultIsOpen: isNFT });

  const navigate = useNavigate();
  const closeDrawer = useCallback(() => {
    setSelectedAccount(null);
    onClose();
    void navigate({ to: "/home" });
  }, [onClose, navigate]);

  // For some reason the drawer doesn't close on esc for this particular component
  // Until we figure out why, we'll have this crutch
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeDrawer();
      }
    };
    document.addEventListener("keydown", handleEsc);

    return () => document.removeEventListener("keydown", handleEsc);
  }, [closeDrawer]);

  const selectedAccountContextValue = useMemo(
    () => ({
      selectedAccount,
      selectAccount: (account: Account | null) => {
        setSelectedAccount(account);
        openDrawer();
      },
    }),
    [selectedAccount, openDrawer]
  );

  return (
    <SelectedAccountContext value={selectedAccountContextValue}>
      <AccountsList />
      <Drawer
        autoFocus={false}
        blockScrollOnMount={false}
        isOpen={isOpen}
        onClose={closeDrawer}
        placement="right"
      >
        <DrawerOverlay />
        <DrawerContent>
          {isNFT && (
            <DrawerBody>
              <NFTDrawerBody nft={{ ...drawerNFT, owner: ownerPkh }} onCloseDrawer={closeDrawer} />
            </DrawerBody>
          )}
          {!isNFT && selectedAccount && (
            <DrawerBody overflow="hidden" overflowY="scroll" paddingRight="0">
              <Flex justifyContent="flex-end" width="100%" paddingRight="24px">
                <DerivationInfoButton marginRight="5px" account={selectedAccount} />
                <CloseDrawerButton onClose={closeDrawer} />
              </Flex>
              <AccountCard accountPkh={selectedAccount.address.pkh} />
            </DrawerBody>
          )}
        </DrawerContent>
      </Drawer>
    </SelectedAccountContext>
  );
};
