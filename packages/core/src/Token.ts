import { type Network } from "@maroni/tezos";
import {
  FA12TokenSchema,
  FA2TokenSchema,
  NFTSchema,
  type RawTzktTokenInfo,
  type RawTzktTokenMetadata,
} from "@maroni/tzkt";
import { BigNumber } from "bignumber.js";

export type TokenId = string;

export type FA12Token = {
  type: "fa1.2";
  contract: string;
  contractAlias?: string | undefined;
  tokenId: "0"; // TzKT uses "0" as the tokenId for FA1.2 tokens
  metadata?: RawTzktTokenMetadata | undefined;
};

export type FA2Token = {
  type: "fa2";
  contract: string;
  contractAlias?: string | undefined;
  tokenId: string;
  metadata?: RawTzktTokenMetadata | undefined;
};

export type NFT = {
  id: number; // TODO: replace with contract + tokenId
  type: "nft";
  contract: string;
  contractAlias?: string | undefined;
  tokenId: string;
  metadata: RawTzktTokenMetadata;
  displayUri: string;
  totalSupply: string | undefined;
};

export type Token = FA12Token | FA2Token | NFT;

export const fromRawToken = (rawToken: RawTzktTokenInfo): Token | null => {
  const metadata = rawToken.metadata;
  if (rawToken.standard === "fa1.2") {
    const fa1result = FA12TokenSchema.safeParse(rawToken);
    if (fa1result.success) {
      return {
        type: "fa1.2",
        metadata: metadata,
        contract: fa1result.data.contract.address,
        contractAlias: fa1result.data.contract.alias,
        tokenId: "0",
      };
    }
    console.warn("Invalid FA1 token: " + JSON.stringify(rawToken));

    return null;
  }

  const nftResult = NFTSchema.safeParse(rawToken);
  if (nftResult.success && metadata) {
    return {
      metadata,
      type: "nft",
      id: nftResult.data.id,
      contract: nftResult.data.contract.address,
      contractAlias: nftResult.data.contract.alias,
      tokenId: nftResult.data.tokenId,
      displayUri: nftResult.data.metadata.displayUri,
      totalSupply: nftResult.data.totalSupply,
    };
  }

  const fa2result = FA2TokenSchema.safeParse(rawToken);
  if (fa2result.success) {
    return {
      type: "fa2",
      metadata,
      contract: fa2result.data.contract.address,
      contractAlias: fa2result.data.contract.alias,
      tokenId: fa2result.data.tokenId,
    };
  }

  console.warn("Invalid FA2 token: " + JSON.stringify(rawToken));
  return null;
};

export const fullId = (token: Token): string => `${token.contract}:${token.tokenId}`;

const defaultTokenName = (asset: Token): string => {
  switch (asset.type) {
    case "fa1.2":
      return DEFAULT_FA1_NAME;
    case "fa2":
      return DEFAULT_FA2_NAME;
    case "nft":
      return DEFAULT_NFT_NAME;
    default: {
      const exhaustive: never = asset;
      throw new Error(`Unsupported token type: ${String(exhaustive)}`);
    }
  }
};

export const tokenNameSafe = (token: Token): string => {
  const name = tokenName(token);
  return name !== undefined && name !== "" ? name : defaultTokenName(token);
};

export const tokenName = (token: Token): string | undefined => token.metadata?.name;

const defaultTokenSymbol = (token: Token): string => {
  switch (token.type) {
    case "fa1.2":
      return DEFAULT_FA1_SYMBOL;
    case "fa2":
      return DEFAULT_FA2_SYMBOL;
    case "nft":
      return DEFAULT_NFT_SYMBOL;
    default: {
      const exhaustive: never = token;
      throw new Error(`Unsupported token type: ${String(exhaustive)}`);
    }
  }
};

export const tokenSymbolSafe = (token: Token): string => {
  const symbol = tokenSymbol(token);
  return symbol !== undefined && symbol !== "" ? symbol : defaultTokenSymbol(token);
};

export const tokenSymbol = (token: Token): string | undefined => token.metadata?.symbol;

export const tokenDecimals = (asset: Token): string =>
  asset.metadata?.decimals ?? DEFAULT_TOKEN_DECIMALS;

// Transfers need declared precision. A missing value cannot distinguish a whole token
// from one of its smallest units. Keep the display fallback separate from this check.
export const hasUsableTokenDecimals = (token: Token): boolean => {
  const decimals = token.metadata?.decimals;
  return decimals !== undefined && /^\d{1,2}$/.test(decimals);
};

export const getRealAmount = (token: Token, prettyAmount: string): string => {
  const amount = new BigNumber(prettyAmount);

  const decimals = tokenDecimals(token);

  return amount.multipliedBy(new BigNumber(10).exponentiatedBy(decimals)).toFixed();
};

export const formatTokenAmount = (amount: string, decimals = DEFAULT_TOKEN_DECIMALS): string => {
  const realAmount = BigNumber(amount).dividedBy(BigNumber(10).pow(decimals));
  try {
    const formatter = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: Number(decimals),
      maximumFractionDigits: Number(decimals),
    });
    return formatter.format(realAmount.toNumber());
  } catch (_) {
    console.warn(`Can't format token amount with decimals = ${decimals}`);
    // there are tokens with decimals > 1000 which is not supported by Intl.NumberFormat
    return formatTokenAmount(amount, "0");
  }
};

// TODO: rebuild, unusable (especially with NFTs)
export const tokenPrettyAmount = (
  amount: string,
  token: Token,
  options?: { showSymbol?: boolean }
) => {
  if (token.type === "nft") {
    return amount;
  }
  const symbol = tokenSymbolSafe(token);
  const decimals = token.metadata?.decimals;
  const trailingSymbol = options?.showSymbol ? ` ${symbol}` : "";
  const result = formatTokenAmount(amount, decimals);

  return `${result}${trailingSymbol}`;
};

export const artifactUri = (nft: NFT): string =>
  nft.metadata.artifactUri !== undefined && nft.metadata.artifactUri !== ""
    ? nft.metadata.artifactUri
    : nft.displayUri;

export const thumbnailUri = (nft: NFT): string =>
  nft.metadata.thumbnailUri !== undefined && nft.metadata.thumbnailUri !== ""
    ? nft.metadata.thumbnailUri
    : nft.displayUri;

export const mimeType = (nft: NFT) =>
  nft.metadata.formats?.find(format => format.uri === artifactUri(nft))?.mimeType;

export const royalties = (nft: NFT): Array<{ address: string; share: number }> => {
  const tokenRoyalties = nft.metadata.royalties;
  if (!tokenRoyalties) {
    return [];
  }

  const totalShares = Math.pow(10, Number(tokenRoyalties.decimals));
  const shares = Object.entries(tokenRoyalties.shares).map(([address, share]) => ({
    address: address,
    share: (Number(share) * 100) / totalShares,
  }));
  shares.sort((a, b) => (a.share < b.share ? 1 : -1));
  return shares;
};

export const metadataUri = (token: Token, network: Network) =>
  `${tokenUri(token, network)}/metadata`;

export const tokenUri = ({ contract, tokenId }: Token, network: Network) =>
  `${network.tzktExplorerUrl}/${contract}/tokens/${tokenId}`;

export const getSmallestUnit = (decimals: number): string => {
  if (decimals < 0) {
    console.warn("Decimals cannot be negative");
    decimals = 0;
  }

  const leadingZeroes = decimals === 0 ? "" : "0." + "0".repeat(decimals - 1);
  return `${leadingZeroes}1`;
};

export const tokenContractName = (token: Token): string =>
  token.contractAlias !== undefined && token.contractAlias !== ""
    ? token.contractAlias
    : token.contract;

const DEFAULT_FA1_NAME = "FA1.2 token";
const DEFAULT_FA2_NAME = "FA2 token";
const DEFAULT_NFT_NAME = "NFT";
const DEFAULT_FA1_SYMBOL = "FA1.2";
const DEFAULT_FA2_SYMBOL = "FA2";
const DEFAULT_NFT_SYMBOL = "NFT";
const DEFAULT_TOKEN_DECIMALS = "0";
