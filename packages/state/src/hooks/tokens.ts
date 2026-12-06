import { skipToken, useQuery } from "@tanstack/react-query";
import { type Token } from "@umami/core";
import { type Network, type RawPkh } from "@umami/tezos";

import { useSelectedNetwork } from "./network";
import { type TokensMap, queryKeys } from "../queries";

export type TokenLookup = (contract: RawPkh, tokenId: string) => Token | undefined;

export const useGetToken = (): TokenLookup => {
  const network = useSelectedNetwork();
  const { data: tokens } = useQuery<TokensMap>({
    queryKey: queryKeys.tokens(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return (contract, tokenId) => tokens?.[contract]?.[tokenId];
};

export const useGetTokenType = (network: Network) => {
  const { data: tokens } = useQuery<TokensMap>({
    queryKey: queryKeys.tokens(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });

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
