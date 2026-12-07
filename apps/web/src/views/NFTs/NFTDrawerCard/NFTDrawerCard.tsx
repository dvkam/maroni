import {
  Button,
  Card,
  CardBody,
  Flex,
  Heading,
  Image,
  Spinner,
  Square,
  Text,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { type NFTBalance, artifactUri, mimeType, tokenName } from "@maroni/core";
import { getIPFSurl } from "@maroni/tezos";
import { type ComponentType, Suspense, lazy } from "react";
import { type ReactPlayerProps } from "react-player";

import { AttributesAccordion } from "./AttributesAccordion";
import { JSONAccordion } from "./JSONAccordion";
import { PropertiesAccordion } from "./PropertiesAccordion";
import { TagsSection } from "./TagsSection";
import { FormPage as SendNFTForm } from "../../../components/SendFlow/NFT/FormPage";
import { useColor } from "../../../styles/useColor";
import { NFTBalancePill } from "../NFTBalancePill";

const isVideoPlayer = (value: unknown): value is ComponentType<ReactPlayerProps> =>
  typeof value === "function";

const NFTVideoPlayer = lazy(async () => {
  const { default: entry } = await import("react-player");
  // The CommonJS build can expose the player under a second default.
  const exported: unknown = entry;
  const player =
    typeof exported === "object" && exported !== null && "default" in exported
      ? exported.default
      : exported;
  if (!isVideoPlayer(player)) {
    throw new TypeError("Unable to load the NFT video player");
  }
  return { default: player };
});

export const NFTDrawerCard = ({ nft }: { nft: NFTBalance }) => {
  const color = useColor();
  const { openWith } = useDynamicModalContext();
  const artifact = artifactUri(nft);
  const url = getIPFSurl(artifact);
  const fallbackUrl = getIPFSurl(nft.displayUri);
  const isVideo = mimeType(nft)?.startsWith("video/");
  const name = tokenName(nft);

  return (
    <Flex flexDirection="column">
      <Card boxShadow="none">
        <CardBody
          justifyContent="center"
          display="flex"
          maxHeight={{ base: "366px", md: "446px" }}
          padding="0"
          aspectRatio={1}
        >
          <Square
            maxHeight={{ base: "366px", md: "446px" }}
            background={color("50")}
            borderRadius="6px"
            size="full"
          >
            {isVideo && artifact.startsWith("ipfs://") ? (
              <video
                aria-label={name}
                autoPlay
                controls
                data-testid="nft-video"
                loop
                playsInline
                src={url}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            ) : isVideo ? (
              <Suspense fallback=<Spinner />>
                <NFTVideoPlayer
                  controls
                  data-testid="nft-video"
                  loop
                  playing
                  playsinline
                  {...(url !== undefined ? { url } : {})}
                />
              </Suspense>
            ) : (
              <Image
                maxHeight={{ base: "366px", md: "446px" }}
                borderRadius="6px"
                objectFit="contain"
                data-testid="nft-image"
                {...(fallbackUrl !== undefined ? { fallbackSrc: fallbackUrl } : {})}
                {...(url !== undefined ? { src: url } : {})}
              />
            )}

            <NFTBalancePill nft={nft} />
          </Square>
        </CardBody>
      </Card>

      <TagsSection nft={nft} />

      <Heading color={color("900")} marginY="12px" size="xl">
        {name}
      </Heading>

      <Text color={color("600")} size="sm">
        {nft.metadata.description}
      </Text>

      <Button
        width="fit-content"
        marginTop="20px"
        padding="10px 24px"
        onClick={() => openWith(<SendNFTForm nft={nft} />)}
        size="lg"
        variant="primary"
      >
        Send
      </Button>

      <AttributesAccordion marginTop="20px" nft={nft} />

      <PropertiesAccordion marginTop={{ base: "24px", md: "30px" }} nft={nft} />

      <JSONAccordion marginTop={{ base: "24px", md: "30px" }} nft={nft} />
    </Flex>
  );
};
