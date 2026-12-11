import { mockFA2TokenRaw } from "@maroni/core";
import { mergeTokensData, setTokenBalancesData } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { Tokens } from "../../../src/views/Tokens";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// `count` FA2 tokens of the main account in the query cache, as the token balance polling
// leaves them there: Token 0, Token 1, …, each with a balance of its own, spread over the four
// contracts of the fixtures.
export const tokens = (count: number) => async (fixture: GalleryFixture) => {
  const { main } = await addFixtureWallet(fixture);
  const balances = Array.from({ length: count }, (_, index) => {
    const balance = mockFA2TokenRaw(index % 4, main.address.pkh, {
      name: `Token ${index}`,
      symbol: `TK${index}`,
      balance: (index + 1) * 1_234_567,
      decimals: 6,
    });
    balance.token.tokenId = String(index);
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
  cataloged: true,
  states: {
    "twelve-tokens": {
      texts: ["Token 0", "Token 11"],
      setup: tokens(12),
      render: () => <Tokens />,
    },
    "three-thousand-tokens": {
      texts: ["Token 0"],
      setup: tokens(3000),
      render: () => <Tokens />,
    },
  },
});
