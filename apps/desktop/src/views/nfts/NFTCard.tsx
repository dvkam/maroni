import { Box, Card, CardBody, Center, Heading, Image, Text } from "@maroni/components/ui";
import { type VirtualListItemProps } from "@maroni/components";
import { type NFTBalanceWithOwner, fullId, thumbnailUri } from "@maroni/core";
import { getIPFSurl, parsePkh } from "@maroni/tezos";
import { useContext } from "react";

import styles from "./NFTCard.module.css";
import { SelectedNFTContext } from "./SelectedNFTContext";
import { AddressPill } from "../../components/AddressPill/AddressPill";
import colors from "../../style/colors";

/**
 * An NFT tile. The picture and the name are one button, which opens the NFT's drawer from the
 * pointer, Enter or Space and stretches over the whole tile; the owner's address pill, a button
 * of its own, sits above it.
 */
export const NFTCard = ({
  nft,
  itemProps,
}: {
  nft: NFTBalanceWithOwner;
  /** The tile's place in a windowed gallery. */
  itemProps?: VirtualListItemProps;
}) => {
  const { selectedNFT, setSelectedNFT: select } = useContext(SelectedNFTContext);
  const url = getIPFSurl(thumbnailUri(nft));
  const fallbackUrl = getIPFSurl(nft.displayUri);
  const name = nft.metadata.name;

  // The pictures are the button's look; its name is the NFT's name below them.
  const nftImageCommonProps = {
    alt: "",
    width: "100%",
    minWidth: "242px",
    minHeight: "242px",
    objectFit: "contain" as const,
    aspectRatio: "1",
    ...(fallbackUrl !== undefined ? { fallbackSrc: fallbackUrl } : {}),
    ...(url !== undefined ? { src: url } : {}),
  };

  /**
   * both the owner and the id must match because two different NFTs
   * can have the same id, but different owners
   * but we should highlight only the selected NFT
   */
  const isSelected =
    selectedNFT && fullId(selectedNFT) === fullId(nft) && selectedNFT.owner === nft.owner;

  return (
    <Card
      minWidth="274px"
      borderRadius="8px"
      data-testid={`nft-card${isSelected ? "-selected" : ""}`}
      {...(itemProps ? { role: "listitem", ...itemProps } : {})}
    >
      <CardBody
        className={styles["body"]}
        padding="16px"
        background={colors.gray[900]}
        border="1px solid"
        borderColor={isSelected ? colors.orangeL : "transparent"}
        borderRadius="8px"
        _hover={{ background: colors.gray[700], borderColor: colors.gray[500] }}
      >
        <button
          className={styles["open"]}
          {...(name === undefined ? { "aria-label": "Select NFT" } : {})}
          data-maroni-control={name ?? "Select NFT"}
          data-testid="nft-card-button"
          onClick={() => select(nft)}
          type="button"
        >
          <Center as="span">
            <Box as="span" position="relative" display="block" width="100%">
              {/* Unfortunately, if we try to get away with two images it doesn't work
                because the blurred one always goes above the normal one.

                So, there are three images which have the same URL, but serve different purposes

                this image is invisible, but its position is default (static),
                not absolute as the other ones which makes the card grow as we resize the window */}
              <Image {...nftImageCommonProps} zIndex={2} opacity="0" />

              {/* this image adds a background blur. The two absolute images are pinned to the
                left edge as well as the top: without it, each sits where it would follow the
                inline image above, one picture's width to the right, over the next tile. */}
              <Image
                {...nftImageCommonProps}
                position="absolute"
                zIndex={0}
                top="0"
                left="0"
                filter="blur(20px)"
              />

              {/* this is the actual NFT image that you see on the card */}
              <Image
                {...nftImageCommonProps}
                position="absolute"
                zIndex={1}
                top="0"
                left="0"
                data-testid="nft-image"
              />
            </Box>
          </Center>
          {/* The drawer's NFT card draws the same count; the two could share one component. */}
          {Number(nft.balance) > 1 && (
            <Text
              as="span"
              position="absolute"
              zIndex={3}
              display="inline"
              height="24px"
              marginTop="-36px"
              marginLeft="10px"
              paddingTop="1px"
              fontSize="14px"
              borderRadius="full"
              backgroundColor="rgba(33, 33, 33, 0.75)"
              data-testid="nft-owned-count"
              paddingX="8px"
            >
              {"x" + nft.balance}
            </Text>
          )}
          <Box as="span" display="block" overflow="hidden" data-testid="nft-card-name">
            <Heading
              as="span"
              display="block"
              overflow="hidden"
              marginTop="15px"
              marginBottom="8px"
              fontSize="sm"
              whiteSpace="nowrap"
              textOverflow="ellipsis"
            >
              {name}
            </Heading>
          </Box>
        </button>

        <Box className={styles["pill"]}>
          <AddressPill address={parsePkh(nft.owner)} />
        </Box>
      </CardBody>
    </Card>
  );
};
