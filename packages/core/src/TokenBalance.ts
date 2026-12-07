import { type RawPkh } from "@maroni/tezos";
import { type RawTzktTokenBalance } from "@maroni/tzkt";

import { type FA12Token, type FA2Token, type NFT, fromRawToken } from "./Token";

type Balance = { balance: string; lastLevel?: number | undefined };
export type FA12TokenBalance = FA12Token & Balance;
export type FA2TokenBalance = FA2Token & Balance;
export type NFTBalance = NFT & Balance;
export type TokenBalanceWithToken = FA12TokenBalance | FA2TokenBalance | NFTBalance;
export type TokenBalance = Pick<TokenBalanceWithToken, "contract" | "tokenId" | "balance">;
export type NFTBalanceWithOwner = NFTBalance & { owner: RawPkh };

export const fromRawTokenBalance = (raw: RawTzktTokenBalance): TokenBalanceWithToken | null => {
  const token = fromRawToken(raw.token);
  if (!token || !raw.balance) {
    return null;
  }

  return { balance: raw.balance, lastLevel: raw.lastLevel, ...token };
};

const getOwner = (nft: NFTBalance): string | undefined =>
  "owner" in nft && typeof nft.owner === "string" ? nft.owner : undefined;

const compareNumbersDesc = (a: number | undefined, b: number | undefined): number => {
  if (a === b) {
    return 0;
  }
  if (a === undefined) {
    return -1;
  }
  if (b === undefined) {
    return 1;
  }
  return b - a;
};

const compareStringsAsc = (a: string | undefined, b: string | undefined): number => {
  if (a === b) {
    return 0;
  }
  if (a === undefined) {
    return 1;
  }
  if (b === undefined) {
    return -1;
  }
  return a < b ? -1 : 1;
};

export const sortedByLastUpdate = <T extends NFTBalance>(nfts: T[]): T[] => {
  const sorted = [...nfts];
  sorted.sort(
    (a, b) =>
      compareNumbersDesc(a.lastLevel, b.lastLevel) ||
      a.id - b.id ||
      compareStringsAsc(getOwner(a), getOwner(b))
  );
  return sorted;
};
