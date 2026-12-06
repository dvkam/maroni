import { createSlice } from "@reduxjs/toolkit";
import { type Token, type TokenId, fromRawToken } from "@umami/core";
import { DefaultNetworks, type Network, type NetworkName, type RawPkh } from "@umami/tezos";
import { type RawTzktTokenInfo } from "@umami/tzkt";

type State = Record<NetworkName, Record<RawPkh, Record<TokenId, Token>> | undefined>;

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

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
      if (UNSAFE_KEYS.has(network.name)) {
        return;
      }
      tokens
        .map(fromRawToken)
        .filter((token): token is Token => Boolean(token))
        .forEach(token => {
          if (UNSAFE_KEYS.has(token.contract) || UNSAFE_KEYS.has(token.tokenId)) {
            return;
          }
          const networkTokens = Object.hasOwn(state, network.name)
            ? (state[network.name] ?? (state[network.name] = {}))
            : (state[network.name] = {});
          const contractTokens = Object.hasOwn(networkTokens, token.contract)
            ? (networkTokens[token.contract] ?? (networkTokens[token.contract] = {}))
            : (networkTokens[token.contract] = {});
          contractTokens[token.tokenId] = token;
        });
    },
  },
});

export const tokensActions = tokensSlice.actions;
