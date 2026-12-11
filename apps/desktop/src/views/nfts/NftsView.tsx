import { Box, Drawer, DrawerBody, DrawerContent, DrawerOverlay, Flex } from "@maroni/components/ui";
import { type NFTBalanceWithOwner } from "@maroni/core";
import { useAllNfts } from "@maroni/state";
import { useEffect, useState } from "react";

import { NFTDrawerBody } from "./NFTDrawerBody";
import { NFTGallery } from "./NFTGallery";
import { SelectedNFTContext } from "./SelectedNFTContext";
import { AssetSearchButton } from "../../components/AssetSearch/AssetSearchButton";
import { NoNFTs } from "../../components/NoItems";
import { TopBar } from "../../components/TopBar";
import { useAccountsFilter } from "../../components/useAccountsFilter";

export const NFTsView = () => {
  const nfts = useAllNfts();

  const { accountsFilter, selectedAccounts } = useAccountsFilter();

  const [drawerNFT, setDrawerNFT] = useState<NFTBalanceWithOwner | undefined>(undefined);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerNFT(undefined);
      }
    };
    document.addEventListener("keydown", onEscape);

    return () => document.removeEventListener("keydown", onEscape);
  }, []);

  const selectedPkhs = new Set(selectedAccounts.map(account => account.address.pkh));
  const selectedNFTs = Object.fromEntries(
    Object.entries(nfts).filter(([pkh]) => selectedPkhs.has(pkh))
  );
  const totalNFTs = Object.values(selectedNFTs)
    .flat()
    .reduce((sum, nft) => sum + Number(nft?.balance || 0), 0);

  const noNFTs = Object.values(selectedNFTs).every(nfts => !nfts || nfts.length === 0);

  return (
    <Flex flexDirection="column" height="100%">
      <TopBar actions=<AssetSearchButton /> subtitle={`(${totalNFTs})`} title="NFTs" />
      {accountsFilter}

      {noNFTs ? (
        <NoNFTs size="lg" />
      ) : (
        <SelectedNFTContext value={{ setSelectedNFT: setDrawerNFT, selectedNFT: drawerNFT }}>
          <Box overflowY="scroll">
            <NFTGallery nftsByOwner={selectedNFTs} />
          </Box>

          <Drawer
            autoFocus={false}
            blockScrollOnMount={false}
            isOpen={!!drawerNFT}
            onClose={() => setDrawerNFT(undefined)}
            placement="right"
          >
            <DrawerOverlay />
            <DrawerContent>
              <DrawerBody>
                {drawerNFT && (
                  <NFTDrawerBody nft={drawerNFT} onCloseDrawer={() => setDrawerNFT(undefined)} />
                )}
              </DrawerBody>
            </DrawerContent>
          </Drawer>
        </SelectedNFTContext>
      )}
    </Flex>
  );
};
