import { type VirtualListItemProps } from "@maroni/components";
import { type NFTBalance, thumbnailUri, tokenNameSafe } from "@maroni/core";
import { formatPkh, getIPFSurl } from "@maroni/tezos";
import { type SyntheticEvent, useState } from "react";

import { NFTBalancePill } from "./NFTBalancePill";
import styles from "./NFTCard.module.css";
import { PyramidIcon } from "../../assets/icons";

/**
 * An image drawn at this many times its natural size or more, in device pixels, is shown with
 * sharp pixels. Thumbnails are rarely that small; pixel art often is, and smoothing smears it.
 * Below this, smooth scaling looks better than visible pixel steps.
 */
export const PIXEL_ART_SCALE = 4;

const isPixelArt = (image: HTMLImageElement): boolean => {
  const { naturalWidth, naturalHeight, clientWidth, clientHeight } = image;
  if (naturalWidth === 0 || naturalHeight === 0) {
    return false;
  }
  const pixelRatio = image.ownerDocument.defaultView?.devicePixelRatio ?? 1;
  // The artwork is contained in its square, so the tighter side sets the scale.
  const scale = Math.min(clientWidth / naturalWidth, clientHeight / naturalHeight) * pixelRatio;
  return scale >= PIXEL_ART_SCALE;
};

/** The images to try, in order: the thumbnail, then the display image if it is another one. */
const imageSources = (nft: NFTBalance): string[] => {
  const sources = [getIPFSurl(thumbnailUri(nft)), getIPFSurl(nft.displayUri)];
  return sources.filter(
    (source, index): source is string =>
      source !== undefined && source !== "" && sources.indexOf(source) === index
  );
};

/** What a tile says its NFT belongs to: the contract's alias, or its shortened address. */
export const nftCollectionName = (nft: NFTBalance): string =>
  nft.contractAlias !== undefined && nft.contractAlias !== ""
    ? nft.contractAlias
    : formatPkh(nft.contract);

export const NFTCard = ({
  nft,
  onClick,
  itemProps,
}: {
  nft: NFTBalance;
  onClick?: () => void;
  /** The tile's place in a windowed grid. */
  itemProps?: VirtualListItemProps;
}) => {
  const sources = imageSources(nft);
  const [failures, setFailures] = useState(0);
  const [loaded, setLoaded] = useState<{ src: string; pixelated: boolean } | null>(null);
  const src = sources[failures];
  const state = src === undefined ? "failed" : loaded?.src === src ? "loaded" : "loading";
  const name = tokenNameSafe(nft);
  const collection = nftCollectionName(nft);
  const balance = Number(nft.balance);

  const onLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    setLoaded({ src: image.getAttribute("src") ?? "", pixelated: isPixelArt(image) });
  };

  const tile = (
    <button
      className={styles["tile"]}
      aria-label={`${name}, ${collection}${balance > 1 ? `, ${nft.balance} owned` : ""}`}
      data-testid="nft-card"
      onClick={onClick}
      type="button"
    >
      <span className={styles["media"]} data-state={state} data-testid="nft-media">
        {src === undefined ? (
          <PyramidIcon className={styles["fallback"]} aria-hidden data-testid="nft-fallback" />
        ) : (
          <img
            className={styles["image"]}
            alt=""
            data-pixelated={state === "loaded" && loaded?.pixelated === true}
            decoding="async"
            draggable={false}
            loading="lazy"
            onError={() => setFailures(failures + 1)}
            onLoad={onLoad}
            src={src}
          />
        )}
        <NFTBalancePill nft={nft} />
      </span>
      <span className={styles["text"]}>
        <span className={styles["name"]} data-testid="name">
          {name}
        </span>
        <span className={styles["collection"]} data-testid="collection">
          {collection}
        </span>
      </span>
    </button>
  );

  return itemProps === undefined ? (
    tile
  ) : (
    <div className={styles["cell"]} role="listitem" {...itemProps}>
      {tile}
    </div>
  );
};
