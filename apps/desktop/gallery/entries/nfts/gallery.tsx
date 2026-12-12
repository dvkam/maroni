import { mockNFTToken } from "@maroni/core";
import { mergeTokensData, setTokenBalancesData } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { NFTsView } from "../../../src/views/nfts/NftsView";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// `count` NFTs of the main account in the query cache, as the token balance polling leaves them
// there: Gallery NFT #0, #1, …, spread over the four contracts of the fixtures, the newest first.
const nfts = (count: number) => async (fixture: GalleryFixture) => {
  const { main } = await addFixtureWallet(fixture);
  const balances = Array.from({ length: count }, (_, index) => {
    const balance = mockNFTToken(index % 4, main.address.pkh, { id: index + 1 });
    balance.token = {
      ...balance.token,
      id: index + 1,
      tokenId: String(index),
      metadata: { ...balance.token.metadata, name: `Gallery NFT #${index}` },
    };
    balance.lastLevel = 5_000_000 - index;
    return balance;
  });
  setTokenBalancesData(fixture.queryClient, MAINNET, balances);
  mergeTokensData(
    fixture.queryClient,
    MAINNET,
    balances.map(balance => balance.token)
  );
};

export default defineEntry({
  opens: "page",
  path: "/nfts",
  cataloged: true,
  states: {
    // The empty state, with its call to buy a first NFT.
    none: {
      texts: ["No NFTs to show", "Buy your first NFT"],
      setup: nfts(0),
      render: () => <NFTsView />,
    },
    "eight-nfts": { texts: ["NFTs", "Gallery NFT #7"], setup: nfts(8), render: () => <NFTsView /> },
    "four-thousand-nfts": {
      texts: ["NFTs", "Gallery NFT #0"],
      setup: nfts(4000),
      render: () => <NFTsView />,
    },
  },
});
