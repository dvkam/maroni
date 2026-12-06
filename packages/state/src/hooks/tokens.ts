import { type Token } from "@maroni/core";
import { type Network, type RawPkh } from "@maroni/tezos";

import { useSelectedNetwork } from "./network";
import { type TokensMap, queryKeys, useQueryCacheData } from "../queries";

export type TokenLookup = (contract: RawPkh, tokenId: string) => Token | undefined;

export const useGetToken = (): TokenLookup => {
  const network = useSelectedNetwork();
  const tokens = useQueryCacheData<TokensMap>(queryKeys.tokens(network));
  return (contract, tokenId) => tokens?.[contract]?.[tokenId];
};

export const useGetTokenType = (network: Network) => {
  const tokens = useQueryCacheData<TokensMap>(queryKeys.tokens(network));

  return (contract: RawPkh): Token["type"] | undefined => {
    const contractTokens = tokens?.[contract];
    if (!contractTokens) {
      return undefined;
    }
    const anyTokenId = Object.keys(contractTokens)[0];
    if (!anyTokenId) {
      return undefined;
    }
    return contractTokens[anyTokenId]?.type;
  };
};
