import { type NFTBalanceWithOwner, mockNFTBalance } from "@maroni/core";
import { mockImplicitAddress } from "@maroni/tezos";
import { type PropsWithChildren, useState } from "react";

import { NFTCard } from "./NFTCard";
import { SelectedNFTContext } from "./SelectedNFTContext";
import { act, render, screen, userEvent, within } from "../../mocks/testUtils";

const TestWrapper = ({ nft, children }: PropsWithChildren<{ nft?: NFTBalanceWithOwner }>) => {
  const [selectedNFT, setSelectedNFT] = useState<NFTBalanceWithOwner | undefined>(nft);

  return (
    <SelectedNFTContext value={{ selectedNFT, setSelectedNFT }}>{children}</SelectedNFTContext>
  );
};

describe("NFTCard", () => {
  it("displays the nft image correctly", () => {
    const nft = { ...mockNFTBalance(0), owner: mockImplicitAddress(0).pkh };
    render(<NFTCard nft={nft} />);

    expect(screen.getByTestId("nft-image")).toHaveAttribute(
      "src",
      "https://ipfs.io/ipfs/zdj7Wk92xWxpzGqT6sE4cx7umUyWaX2Ck8MrSEmPAR31sNWG0"
    );
  });

  describe("highlighting", () => {
    it("doesn't highlight the NFT if it's not selected", () => {
      const nft = { ...mockNFTBalance(0), owner: mockImplicitAddress(0).pkh };
      render(
        <TestWrapper>
          <NFTCard nft={nft} />
        </TestWrapper>
      );

      expect(screen.queryByTestId("nft-card-selected")).not.toBeInTheDocument();
      expect(screen.getByTestId("nft-card")).toBeInTheDocument();
    });

    it("doesn't highlight the NFT if its owner doesn't match", () => {
      const nft = { ...mockNFTBalance(0), owner: mockImplicitAddress(0).pkh };
      render(
        <TestWrapper nft={{ ...nft, owner: mockImplicitAddress(1).pkh }}>
          <NFTCard nft={nft} />
        </TestWrapper>
      );

      expect(screen.queryByTestId("nft-card-selected")).not.toBeInTheDocument();
      expect(screen.getByTestId("nft-card")).toBeInTheDocument();
    });

    it("highlights the NFT if it's selected", () => {
      const nft = { ...mockNFTBalance(0), owner: mockImplicitAddress(0).pkh };
      render(
        <TestWrapper nft={nft}>
          <NFTCard nft={nft} />
        </TestWrapper>
      );

      expect(screen.getByTestId("nft-card-selected")).toBeInTheDocument();
      expect(screen.queryByTestId("nft-card")).not.toBeInTheDocument();
    });

    it("highlights the NFT on click", async () => {
      const user = userEvent.setup();
      const nft = { ...mockNFTBalance(0), owner: mockImplicitAddress(0).pkh };

      render(
        <TestWrapper>
          <NFTCard nft={nft} />
        </TestWrapper>
      );

      await act(() => user.click(screen.getByTestId("nft-card-button")));

      expect(screen.getByTestId("nft-card-selected")).toBeInTheDocument();
      expect(screen.queryByTestId("nft-card")).not.toBeInTheDocument();
    });
  });

  describe("keyboard", () => {
    const nft = { ...mockNFTBalance(0), owner: mockImplicitAddress(0).pkh };
    const name = nft.metadata.name ?? "Select NFT";

    it("is a button named by the NFT, reached by Tab before the owner's pill", async () => {
      const user = userEvent.setup();
      render(
        <TestWrapper>
          <NFTCard nft={nft} />
        </TestWrapper>
      );

      const open = screen.getByRole("button", { name });
      await act(() => user.tab());

      expect(open).toHaveFocus();
      expect(within(open).getByTestId("nft-image")).toBeInTheDocument();
      expect(within(open).queryByTestId("address-pill")).not.toBeInTheDocument();
    });

    it.each(["{Enter}", " "])("opens the NFT with %s", async key => {
      const user = userEvent.setup();
      render(
        <TestWrapper>
          <NFTCard nft={nft} />
        </TestWrapper>
      );

      screen.getByRole("button", { name }).focus();
      await act(() => user.keyboard(key));

      expect(screen.getByTestId("nft-card-selected")).toBeInTheDocument();
    });
  });
});
