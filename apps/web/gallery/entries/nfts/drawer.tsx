import { mockNFTBalance } from "@maroni/core";

import { NFTDrawer } from "../../../src/views/NFTs/NFTDrawer";
import { defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// The drawer an NFT tile opens, with the unit tests' first NFT: its picture, its details and its
// metadata, taller than a phone's screen.
export default defineEntry({
  opens: "drawer",
  cataloged: false,
  states: {
    default: {
      texts: ["Send"],
      setup: addFixtureWallet,
      render: () => <NFTDrawer nft={mockNFTBalance(0)} />,
    },
  },
});
