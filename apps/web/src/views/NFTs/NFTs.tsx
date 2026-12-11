import { Box, Flex, Heading, SimpleGrid } from "@maroni/components/ui";
import { useDynamicDrawerContext } from "@maroni/components";
import { fullId } from "@maroni/core";
import { BigNumber } from "bignumber.js";

import { NFTCard } from "./NFTCard";
import { NFTDrawer } from "./NFTDrawer";
import { NFTFilter, useNFTFilter } from "./NFTFilter";
import { AssetSearchButton } from "../../components/AssetSearch/AssetSearchButton";
import { EmptyMessage } from "../../components/EmptyMessage";
import { VerifyMessage, useIsAccountVerified } from "../../components/Onboarding/VerificationFlow";
import { ViewOverlay } from "../../components/ViewOverlay/ViewOverlay";
import { useColor } from "../../styles/useColor";

export const NFTs = () => {
  const isVerified = useIsAccountVerified();
  const color = useColor();
  const { openWith } = useDynamicDrawerContext();
  const { nfts, options: nftFilterOptions, getCheckboxProps, selected } = useNFTFilter();
  const totalCount = nfts.reduce((acc, nft) => acc.plus(nft.balance), BigNumber(0)).toNumber();

  const gridTemplateColumns = {
    base: "repeat(auto-fit, minmax(min(100%/2, max(157px, 100%/5)), 1fr))",
    md: "repeat(auto-fit, minmax(min(100%/2, max(236px, 100%/5)), 1fr))",
  };

  return (
    <>
      <Flex zIndex={1} flexDirection="column" flexGrow={1} gap={{ base: "12px", md: "30px" }}>
        {nfts.length ? (
          <>
            <Flex alignItems="flex-start" justifyContent="space-between">
              <NFTFilter
                getCheckboxProps={getCheckboxProps}
                options={nftFilterOptions}
                selected={selected}
              />
              <Flex alignItems="center" gap="8px" height="30px">
                <Heading color={color("600")} data-testid="total-count" size="sm">
                  {totalCount}
                </Heading>
                <AssetSearchButton />
              </Flex>
            </Flex>
            <SimpleGrid
              gridTemplateColumns={gridTemplateColumns}
              spacingX="12px"
              spacingY={{ base: "18px", md: "30px" }}
            >
              {nfts.map(nft => (
                <NFTCard
                  key={fullId(nft)}
                  nft={nft}
                  onClick={() => openWith(<NFTDrawer nft={nft} />)}
                />
              ))}
              {/* empty boxes to make up to a full row */}
              {Array.from({ length: 4 - (nfts.length % 4) }, (_, index) => (
                <Box key={index} />
              ))}
            </SimpleGrid>
          </>
        ) : isVerified ? (
          <EmptyMessage
            margin="auto"
            cta="Buy your first NFT"
            ctaUrl="https://objkt.com/"
            subtitle={"Explore and purchase unique digital assets\n to start your collection."}
            title="Browse NFTs"
          />
        ) : (
          <VerifyMessage />
        )}
      </Flex>
      {!nfts.length && <ViewOverlay iconType="nfts" />}
    </>
  );
};
