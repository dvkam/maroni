import { AspectRatio, Flex, Heading, Image } from "@maroni/components/ui";
import { type NFT, thumbnailUri } from "@maroni/core";
import { getIPFSurl } from "@maroni/tezos";

import { useColor } from "../../../styles/useColor";

export const NFTTile = ({ nft }: { nft: NFT }) => {
  const url = getIPFSurl(thumbnailUri(nft));
  const fallbackUrl = getIPFSurl(nft.displayUri);
  const color = useColor();

  return (
    <Flex
      alignItems="center"
      width="100%"
      padding="15px 16px"
      background={color("100")}
      borderRadius="4px"
      aria-label="nft"
      data-testid="nft-name"
    >
      <AspectRatio width="42px" ratio={1}>
        <Image
          borderRadius="4px"
          {...(fallbackUrl !== undefined ? { fallbackSrc: fallbackUrl } : {})}
          {...(url !== undefined ? { src: url } : {})}
        />
      </AspectRatio>
      <Heading marginLeft="16px" color={color("900")} size="md">
        {nft.metadata.name}
      </Heading>
    </Flex>
  );
};
