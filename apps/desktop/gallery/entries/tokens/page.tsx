import { mockFA2TokenRaw } from "@maroni/core";
import { mergeTokensData, setTokenBalancesData } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";

import { TokensPage } from "../../../src/views/tokens/TokensPage";
import { type GalleryFixture, defineEntry } from "../../entry";
import { addFixtureWallet } from "../../fixtures";

// `perAccount` FA2 tokens of each of the wallet's two accounts in the query cache, as the token
// balance polling leaves them there, spread over the four contracts of the fixtures.
export const tokens = (perAccount: number) => async (fixture: GalleryFixture) => {
  const accounts = Object.values(await addFixtureWallet(fixture));
  const balances = accounts.flatMap(account =>
    Array.from({ length: perAccount }, (_, index) => {
      const balance = mockFA2TokenRaw(index % 4, account.address.pkh, {
        name: `Token ${index}`,
        symbol: `TK${index}`,
        balance: (index + 1) * 1_234_567,
        decimals: 6,
      });
      balance.token.tokenId = String(index);
      return balance;
    })
  );
  setTokenBalancesData(fixture.queryClient, MAINNET, balances);
  mergeTokensData(
    fixture.queryClient,
    MAINNET,
    balances.map(balance => balance.token)
  );
};

export default defineEntry({
  opens: "page",
  path: "/tokens",
  cataloged: true,
  states: {
    "six-tokens": { texts: ["Tokens", "Token 2"], setup: tokens(3), render: () => <TokensPage /> },
    "three-thousand-tokens": {
      texts: ["Tokens", "Token 0"],
      setup: tokens(1500),
      render: () => <TokensPage />,
    },
  },
});
