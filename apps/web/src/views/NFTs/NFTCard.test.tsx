import { readFileSync } from "node:fs";
import { join } from "node:path";

import { mockNFTBalance } from "@maroni/core";
import { fireEvent } from "@testing-library/react";

import { NFTCard, PIXEL_ART_SCALE } from "./NFTCard";
import { render, screen } from "../../testUtils";

const THUMBNAIL = "https://ipfs.io/ipfs/zdj7Wk92xWxpzGqT6sE4cx7umUyWaX2Ck8MrSEmPAR31sNWG0";

const image = () => screen.getByTestId("nft-media").querySelector("img");

// jsdom lays nothing out, so an image's sizes are set by hand.
const setSizes = (
  element: HTMLImageElement,
  sizes: { naturalWidth: number; naturalHeight: number; clientWidth: number; clientHeight: number }
) => {
  for (const [key, value] of Object.entries(sizes)) {
    Object.defineProperty(element, key, { configurable: true, value });
  }
};

describe("<NFTCard />", () => {
  it("is a button named after the NFT and its collection", () => {
    const nft = mockNFTBalance(0, { contractAlias: "Tezzardz" });
    render(<NFTCard nft={nft} />);

    expect(screen.getByRole("button", { name: "Tezzardz #0, Tezzardz" })).toHaveAttribute(
      "type",
      "button"
    );
    expect(screen.getByTestId("name")).toHaveTextContent("Tezzardz #0");
    expect(screen.getByTestId("collection")).toHaveTextContent("Tezzardz");
  });

  it("names the collection by its shortened address without an alias, and the count it holds", () => {
    const nft = mockNFTBalance(0, { balance: "10" });
    render(<NFTCard nft={nft} />);

    expect(screen.getByTestId("collection")).toHaveTextContent(/^KT1\w{2}\.\.\.\w{5}$/);
    expect(screen.getByRole("button")).toHaveAccessibleName(
      `Tezzardz #0, ${screen.getByTestId("collection").textContent}, 10 owned`
    );
    expect(screen.getByTestId("nft-balance")).toHaveTextContent("10");
  });

  it("hides the count when the balance is 1", () => {
    render(<NFTCard nft={mockNFTBalance(0, { balance: "1" })} />);

    expect(screen.queryByTestId("nft-balance")).not.toBeInTheDocument();
  });

  it("calls onClick when the tile is pressed", () => {
    const onClick = vi.fn();
    render(<NFTCard nft={mockNFTBalance(0)} onClick={onClick} />);

    fireEvent.click(screen.getByRole("button"));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  describe("image area", () => {
    // The rules of a class in the tile's stylesheet, which jsdom does not apply.
    const rules = (selector: string) => {
      const css = readFileSync(join(__dirname, "NFTCard.module.css"), "utf8");
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // A rule of its own, not the last selector of a list.
      return new RegExp(`(?:^|(?<!,)\\n)${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    };

    it("takes its square shape from the column, and the image fills it without cropping", () => {
      expect(rules(".media")).toMatch(/width: 100%;/);
      expect(rules(".media")).toMatch(/aspect-ratio: 1 \/ 1;/);
      expect(rules(".media")).toMatch(/overflow: hidden;/);
      for (const declaration of [
        /position: absolute;/,
        /inset: 0;/,
        /width: 100%;/,
        /height: 100%;/,
        /object-fit: contain;/,
      ]) {
        expect(rules(".image")).toMatch(declaration);
      }
      expect(rules(".fallback")).toMatch(/position: absolute;/);
      expect(rules(".name")).toMatch(/line-height: 18px;/);
      expect(rules(".collection")).toMatch(/line-height: 16px;/);
      expect(rules(".name,\n.collection")).toMatch(/white-space: nowrap;/);
    });

    // The square comes from the media element's class, which holds every rule of its shape; the
    // image is positioned inside it, so nothing about the image can change the tile's size.
    const expectSquare = () => {
      const media = screen.getByTestId("nft-media");
      expect(media.className).not.toBe("");
      expect(media.parentElement).toBe(screen.getByRole("button"));
      expect(media).toBe(screen.getByRole("button").firstElementChild);
      return media;
    };

    it("is a square with the thumbnail inside it while the image loads", () => {
      render(<NFTCard nft={mockNFTBalance(0)} />);

      const media = expectSquare();
      expect(media).toHaveAttribute("data-state", "loading");
      expect(image()).toHaveAttribute("src", THUMBNAIL);
      expect(image()).toHaveAttribute("alt", "");
      expect(image()).toHaveAttribute("loading", "lazy");
      expect(image()).not.toHaveAttribute("width");
      expect(image()).not.toHaveAttribute("height");
    });

    it("stays the same element after the image loads", () => {
      render(<NFTCard nft={mockNFTBalance(0)} />);
      const media = expectSquare();

      fireEvent.load(image()!);

      expect(expectSquare()).toBe(media);
      expect(media).toHaveAttribute("data-state", "loaded");
      expect(image()).toHaveAttribute("data-pixelated", "false");
    });

    it("keeps the pixels of a small image sharp when it is drawn many times its size", () => {
      render(<NFTCard nft={mockNFTBalance(0)} />);
      setSizes(image()!, {
        naturalWidth: 16,
        naturalHeight: 16,
        clientWidth: 16 * PIXEL_ART_SCALE,
        clientHeight: 16 * PIXEL_ART_SCALE,
      });

      fireEvent.load(image()!);

      expect(image()).toHaveAttribute("data-pixelated", "true");
    });

    it("scales a thumbnail near its size smoothly", () => {
      render(<NFTCard nft={mockNFTBalance(0)} />);
      setSizes(image()!, {
        naturalWidth: 600,
        naturalHeight: 150,
        clientWidth: 241,
        clientHeight: 241,
      });

      fireEvent.load(image()!);

      expect(image()).toHaveAttribute("data-pixelated", "false");
    });

    it("tries the display image when the thumbnail fails, then shows the fallback in the same square", () => {
      const nft = mockNFTBalance(0);
      render(
        <NFTCard
          nft={{ ...nft, metadata: { ...nft.metadata, thumbnailUri: "ipfs://thumbnail" } }}
        />
      );
      const media = expectSquare();
      expect(image()).toHaveAttribute("src", "https://ipfs.io/ipfs/thumbnail");

      fireEvent.error(image()!);
      expect(image()).toHaveAttribute("src", THUMBNAIL);
      expect(media).toHaveAttribute("data-state", "loading");

      fireEvent.error(image()!);
      expect(expectSquare()).toBe(media);
      expect(media).toHaveAttribute("data-state", "failed");
      expect(image()).toBeNull();
      expect(screen.getByTestId("nft-fallback")).toHaveAttribute("aria-hidden", "true");
      // The name still names the tile.
      expect(screen.getByRole("button")).toHaveAccessibleName(/^Tezzardz #0, /);
    });
  });
});
