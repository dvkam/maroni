import { Flex, Heading, SimpleGrid } from "@maroni/components/ui";
import {
  useDynamicDrawerContext,
  useVirtualWindow,
  virtualListItemProps,
  virtualSlots,
} from "@maroni/components";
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

/**
 * A tile costs six elements, and nine with a count and a failed image, so past this many tiles
 * the grid alone could pass 1,800 elements. Larger collections render only the rows on screen;
 * smaller ones render every tile.
 */
export const NFTS_WINDOW_THRESHOLD = 200;

// A row before it is measured: a 241px square, the gap under it and two lines of text.
const ESTIMATED_NFT_ROW_HEIGHT = 290;

// The space between two columns.
const COLUMN_GAP = "12px";

// Between two and five columns, each at least as wide as the given width while two fit. A track
// is at most the width that leaves room for the gaps between two columns, and at least the width
// that leaves room for the gaps between five; 1px less, so that rounding never takes a column
// away. `auto-fill` keeps the empty tracks of a short last row, so a tile is as wide in a
// collection of one as in one of thousands.
const columns = (minWidth: string) =>
  `repeat(auto-fill, minmax(min((100% - ${COLUMN_GAP} - 1px) / 2, max(${minWidth}, (100% - 4 * ${COLUMN_GAP} - 1px) / 5)), 1fr))`;

const GRID_TEMPLATE_COLUMNS = { base: columns("157px"), md: columns("236px") };

export const NFTs = () => {
  const isVerified = useIsAccountVerified();
  const color = useColor();
  const { openWith } = useDynamicDrawerContext();
  const { nfts, options: nftFilterOptions, getCheckboxProps, selected } = useNFTFilter();
  const totalCount = nfts.reduce((acc, nft) => acc.plus(nft.balance), BigNumber(0)).toNumber();
  const count = nfts.length;
  const {
    ref,
    isWindowed,
    window: nftWindow,
  } = useVirtualWindow<HTMLElement>({
    count,
    enabled: count > NFTS_WINDOW_THRESHOLD,
    estimatedRowHeight: ESTIMATED_NFT_ROW_HEIGHT,
    layout: "grid",
    estimatedColumns: 4,
    overscan: 2,
  });

  return (
    <>
      <Flex zIndex={1} flexDirection="column" flexGrow={1} gap={{ base: "12px", md: "30px" }}>
        {count ? (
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
              ref={ref}
              gridTemplateColumns={GRID_TEMPLATE_COLUMNS}
              spacingX={COLUMN_GAP}
              spacingY={{ base: "18px", md: "30px" }}
              data-testid="nft-grid"
              {...(isWindowed ? { role: "list", "aria-label": "NFTs" } : {})}
            >
              {virtualSlots(nftWindow).map(slot => {
                if (slot.kind === "space") {
                  return (
                    <div
                      key={slot.key}
                      style={{ gridColumn: "1 / -1", height: slot.height }}
                      aria-hidden
                    />
                  );
                }
                const nft = nfts[slot.index];
                return (
                  nft && (
                    <NFTCard
                      key={fullId(nft)}
                      nft={nft}
                      onClick={() => openWith(<NFTDrawer nft={nft} />)}
                      {...(isWindowed
                        ? { itemProps: virtualListItemProps(slot.index, count) }
                        : {})}
                    />
                  )
                );
              })}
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
      {!count && <ViewOverlay iconType="nfts" />}
    </>
  );
};
