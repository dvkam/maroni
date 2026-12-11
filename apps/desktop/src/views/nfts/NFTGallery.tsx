import { SimpleGrid } from "@maroni/components/ui";
import { useVirtualWindow, virtualListItemProps, virtualSlots } from "@maroni/components";
import { type NFTBalance, fullId, sortedByLastUpdate } from "@maroni/core";
import { type RawPkh } from "@maroni/tezos";

import { NFTCard } from "./NFTCard";

/**
 * An NFT tile costs about 24 elements, so past this many tiles the gallery alone passes 1,900
 * elements. Longer galleries render only the rows on screen; shorter ones render every tile.
 */
export const NFTS_WINDOW_THRESHOLD = 80;

// A row before it is measured: a 242px square image, the name, the owner pill and the padding.
const ESTIMATED_NFT_ROW_HEIGHT = 360;

export const NFTGallery = ({
  nftsByOwner,
}: {
  nftsByOwner: Record<RawPkh, NFTBalance[] | undefined>;
}) => {
  const allNFTs = Object.entries(nftsByOwner).flatMap(([owner, nfts]) =>
    (nfts || []).map(nft => ({ owner, ...nft }))
  );
  const sortedNFTs = sortedByLastUpdate(allNFTs);
  const count = sortedNFTs.length;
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

  let gridTemplateColumns = "repeat(auto-fit, minmax(min(100%/2, max(274px, 100%/7)), 1fr))";
  if (allNFTs.length < 3) {
    gridTemplateColumns = `repeat(auto-fit, min(100% / ${allNFTs.length} - 16px, 450px))`;
  }

  return (
    <SimpleGrid
      ref={ref}
      gridTemplateColumns={gridTemplateColumns}
      marginBottom="16px"
      minChildWidth="340px"
      spacing="16px"
      {...(isWindowed ? { role: "list" } : {})}
    >
      {virtualSlots(nftWindow).map(slot => {
        if (slot.kind === "space") {
          return (
            <div key={slot.key} style={{ gridColumn: "1 / -1", height: slot.height }} aria-hidden />
          );
        }
        const nft = sortedNFTs[slot.index];
        return (
          nft && (
            <NFTCard
              key={`${nft.owner}:${fullId(nft)}`}
              nft={nft}
              {...(isWindowed ? { itemProps: virtualListItemProps(slot.index, count) } : {})}
            />
          )
        );
      })}
    </SimpleGrid>
  );
};
