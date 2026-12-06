import { createSlice } from "@reduxjs/toolkit";
import { type Token, type TokenId, fromRawToken } from "@umami/core";
import { DefaultNetworks, type Network, type NetworkName, type RawPkh } from "@umami/tezos";
import { type RawTzktTokenInfo } from "@umami/tzkt";

type State = Record<NetworkName, Record<RawPkh, Record<TokenId, Token>> | undefined>;

export const tokensInitialState: State = Object.fromEntries(
  DefaultNetworks.map(network => [network.name, {}])
);

export const tokensSlice = createSlice({
  name: "tokens",
  initialState: tokensInitialState,
  reducers: {
    reset: () => tokensInitialState,
    addTokens: (
      state: State,
      {
        payload: { network, tokens },
      }: { payload: { network: Network; tokens: RawTzktTokenInfo[] } }
    ) => {
      tokens
        .map(fromRawToken)
        .filter((token): token is Token => Boolean(token))
        .forEach(token => {
          const networkTokens = (state[network.name] ??= {});
          const contractTokens = (networkTokens[token.contract] ??= {});
          contractTokens[token.tokenId] = token;
        });
    },
  },
});

export const tokensActions = tokensSlice.actions;
