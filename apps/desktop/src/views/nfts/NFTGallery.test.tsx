import { type NFTBalance } from "@maroni/core";
import { type RawPkh, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";

import { NFTGallery, NFTS_WINDOW_THRESHOLD } from "./NFTGallery";
import { render, screen, within } from "../../mocks/testUtils";
import { mockNFTBalance } from "../../mocks/tokens";

const fixture = (nftsByOwner: Record<RawPkh, NFTBalance[] | undefined>) => (
  <NFTGallery nftsByOwner={nftsByOwner} />
);

describe("NFTGallery", () => {
  it("sorts the nft by lastLevel in descending order", () => {
    const nft1 = mockNFTBalance(mockContractAddress(0).pkh, "nft1", 1);
    const nft2 = mockNFTBalance(mockContractAddress(1).pkh, "nft2", 2);
    const nft3 = mockNFTBalance(mockContractAddress(2).pkh, "nft3", 3);
    const nft4 = mockNFTBalance(mockContractAddress(3).pkh, "nft4", 4);
    const nftsByOwner = {
      [mockImplicitAddress(1).pkh]: [nft1, nft3],
      [mockImplicitAddress(2).pkh]: [nft2, nft4],
    };
    render(fixture(nftsByOwner));

    const nftNames = screen.getAllByTestId("nft-card-name");
    expect(nftNames[0]).toHaveTextContent("nft4");
    expect(nftNames[1]).toHaveTextContent("nft3");
    expect(nftNames[2]).toHaveTextContent("nft2");
    expect(nftNames[3]).toHaveTextContent("nft1");
  });

  it("sorts the nft by id in ascending order if last level is the same", () => {
    const nft1 = mockNFTBalance(mockContractAddress(1).pkh, "nft1", 1, 10);
    const nft2 = mockNFTBalance(mockContractAddress(2).pkh, "nft2", 1, 11);
    const nftsByOwner = {
      [mockImplicitAddress(1).pkh]: [nft1],
      [mockImplicitAddress(2).pkh]: [nft2],
    };
    render(fixture(nftsByOwner));

    const nftNames = screen.getAllByTestId("nft-card-name");
    expect(nftNames[0]).toHaveTextContent("nft1");
    expect(nftNames[1]).toHaveTextContent("nft2");
  });

  it("renders every tile and no tile positions up to the threshold", () => {
    const nfts = [1, 2, 3].map(index =>
      mockNFTBalance(mockContractAddress(index).pkh, `nft${index}`, index)
    );
    render(fixture({ [mockImplicitAddress(1).pkh]: nfts }));

    expect(screen.getAllByTestId("nft-card-name")).toHaveLength(3);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  describe("past the threshold", () => {
    const innerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");

    beforeEach(() => {
      // A 600px window, so the windowed gallery renders a known handful of rows.
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    });

    afterEach(() => {
      if (innerHeight) {
        Object.defineProperty(window, "innerHeight", innerHeight);
      }
    });

    it("renders only the rows on screen, each tile with its place in the gallery", () => {
      const count = NFTS_WINDOW_THRESHOLD + 1;
      const nfts = Array.from({ length: count }, (_, index) => ({
        ...mockNFTBalance(mockContractAddress(0).pkh, `nft${index}`, count - index),
        tokenId: String(index),
      }));
      render(fixture({ [mockImplicitAddress(1).pkh]: nfts }));

      const tiles = screen.getAllByRole("listitem");
      expect(tiles.length).toBeGreaterThan(4);
      expect(tiles.length).toBeLessThan(30);
      // Whole rows of the four columns assumed before the grid is laid out.
      expect(tiles.length % 4).toBe(0);
      tiles.forEach((tile, index) => {
        expect(tile).toHaveAttribute("aria-posinset", String(index + 1));
        expect(tile).toHaveAttribute("aria-setsize", String(count));
      });
      // The newest come first.
      expect(within(tiles[0]!).getByTestId("nft-card-name")).toHaveTextContent("nft0");
    });
  });
});
