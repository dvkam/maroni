import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Delegate,
  type FA12TokenBalance,
  type FA2TokenBalance,
  type NFTBalance,
  type TokenBalanceWithToken,
} from "@umami/core";
import { type RawPkh, mutezToTez } from "@umami/tezos";
import { type TokenTransferOperation } from "@umami/tzkt";
import { BigNumber } from "bignumber.js";
import { useCallback } from "react";

import { useSelectedNetwork } from "./network";
import { useGetToken } from "./tokens";
import {
  type AccountState,
  type AccountStatesMap,
  type AccountTokenBalancesMap,
  type AccountUnstakeRequestsMap,
  type BlockInfo,
  DEFAULT_POLLING_STATUS,
  type PollingStatus,
  type TokenTransfersMap,
  queryKeys,
  refetchAllPolling,
} from "../queries";

const EMPTY_ACCOUNT_STATES: AccountStatesMap = {};
const EMPTY_TOKEN_BALANCES: AccountTokenBalancesMap = {};
const EMPTY_UNSTAKE_REQUESTS: AccountUnstakeRequestsMap = {};
const EMPTY_TOKEN_TRANSFERS: TokenTransfersMap = {};
const EMPTY_BAKERS: Delegate[] = [];

const useAccountStatesMap = (): AccountStatesMap => {
  const network = useSelectedNetwork();
  const { data } = useQuery<AccountStatesMap>({
    queryKey: queryKeys.accountStates(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? EMPTY_ACCOUNT_STATES;
};

const useTokenBalancesMap = (): AccountTokenBalancesMap => {
  const network = useSelectedNetwork();
  const { data } = useQuery<AccountTokenBalancesMap>({
    queryKey: queryKeys.tokenBalances(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? EMPTY_TOKEN_BALANCES;
};

export const useUnstakeRequestsMap = (): AccountUnstakeRequestsMap => {
  const network = useSelectedNetwork();
  const { data } = useQuery<AccountUnstakeRequestsMap>({
    queryKey: queryKeys.unstakeRequests(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? EMPTY_UNSTAKE_REQUESTS;
};

export const useGetAccountState = () => {
  const accountStates = useAccountStatesMap();
  const tokenBalances = useTokenBalancesMap();
  const unstakeRequests = useUnstakeRequestsMap();

  return (pkh: string): AccountState | undefined => {
    const balanceInfo = accountStates[pkh];
    const tokens = tokenBalances[pkh];
    const requests = unstakeRequests[pkh];

    if (balanceInfo === undefined && tokens === undefined && requests === undefined) {
      return undefined;
    }

    return {
      ...balanceInfo,
      ...(tokens !== undefined ? { tokens } : {}),
      ...(requests !== undefined ? { unstakeRequests: requests } : {}),
    };
  };
};

export const useGetAccountDelegate = () => {
  const accountStates = useAccountStatesMap();
  return (pkh: string) => accountStates[pkh]?.delegate;
};

// returns spendable balance
export const useGetAccountBalance = () => {
  const accountStates = useAccountStatesMap();

  return (pkh: string) => {
    const state = accountStates[pkh];
    if (!state) {
      return undefined;
    }
    return state.balance;
  };
};

// Tenderbake guarantees block finality after 2 confirmations
export const useIsBlockFinalised = (level: number) => {
  const network = useSelectedNetwork();
  const { data } = useQuery<BlockInfo>({
    queryKey: queryKeys.latestBlock(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  const currentLevel = data?.level;

  return currentLevel ? currentLevel - level >= 2 : null;
};

export const useAllNfts = (): Record<RawPkh, NFTBalance[] | undefined> => {
  const getAccountNFTs = useGetAccountNFTs();
  const accountStates = useAccountStatesMap();
  const tokenBalances = useTokenBalancesMap();

  const addresses = new Set([...Object.keys(accountStates), ...Object.keys(tokenBalances)]);

  return Object.fromEntries([...addresses].map(address => [address, getAccountNFTs(address)]));
};

const useGetAccountAssets = () => {
  const getToken = useGetToken();
  const tokenBalances = useTokenBalancesMap();

  return (pkh: string): TokenBalanceWithToken[] => {
    const balances = tokenBalances[pkh] || [];

    return balances
      .map(({ contract, tokenId, ...rest }) => {
        const token = getToken(contract, tokenId);
        return token && { ...token, ...rest };
      })
      .filter((item): item is TokenBalanceWithToken => Boolean(item));
  };
};

const useGetAccountFA2Tokens = () => {
  const getAssets = useGetAccountAssets();

  return (pkh: string) =>
    getAssets(pkh).filter((asset): asset is FA2TokenBalance => asset.type === "fa2");
};

const useGetAccountFA1Tokens = () => {
  const getAssets = useGetAccountAssets();

  return (pkh: string) =>
    getAssets(pkh).filter((asset): asset is FA12TokenBalance => asset.type === "fa1.2");
};

export const useGetAccountAllTokens = () => {
  const getFA1 = useGetAccountFA1Tokens();
  const getFA2 = useGetAccountFA2Tokens();

  return (pkh: string) => [...getFA1(pkh), ...getFA2(pkh)];
};

export const useGetAccountNFTs = () => {
  const getAssets = useGetAccountAssets();

  return (pkh: string) =>
    getAssets(pkh).filter((asset): asset is NFTBalance => asset.type === "nft");
};

export const useGetTokenTransfer = () => {
  const network = useSelectedNetwork();
  const { data } = useQuery<TokenTransfersMap>({
    queryKey: queryKeys.tokenTransfers(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  const tokenTransfers = data ?? EMPTY_TOKEN_TRANSFERS;

  return (transactionId: number): TokenTransferOperation | undefined => {
    const transfer = tokenTransfers[transactionId];
    return transfer && { ...transfer, type: "token_transfer" };
  };
};

const useConversionRate = () => {
  const { data } = useQuery<number | undefined>({
    queryKey: queryKeys.conversionRate(),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data;
};

export const useTezToDollar = () => {
  const rate = useConversionRate();

  if (!rate) {
    return () => undefined;
  }

  // tezosBalance is in tez
  return (tezosBalanceTez: string): BigNumber =>
    BigNumber(tezosBalanceTez).multipliedBy(rate).decimalPlaces(2, BigNumber.ROUND_UP);
};

export const useMutezToUsd = () => {
  const tezToDollar = useTezToDollar();

  return (tezosBalanceMutez: string) => tezToDollar(mutezToTez(tezosBalanceMutez).toFixed());
};

export const useGetDollarBalance = () => {
  const tezToDollar = useTezToDollar();

  const getAccountBalance = useGetAccountBalance();

  return (pkh: string) => {
    const mutezBalance = getAccountBalance(pkh);

    return mutezBalance === undefined ? undefined : tezToDollar(mutezToTez(mutezBalance).toFixed());
  };
};

/**
 * @returns Total spendable balance across all accounts in both mutez and USD
 *          or null if there are no balances (not fetched yet, for example)
 */
export const useSpendableBalanceOfAllAccounts = () => {
  const accountStates = useAccountStatesMap();
  const tezToDollar = useTezToDollar();

  const balances = Object.values(accountStates);

  if (balances.length === 0) {
    return null;
  }

  const totalBalance = balances.reduce((acc, curr) => acc.plus(curr?.balance || 0), BigNumber(0));

  const usdBalance = tezToDollar(mutezToTez(totalBalance).toFixed());

  return { mutez: totalBalance.toFixed(), usd: usdBalance };
};

export const useBakerList = (): Delegate[] => {
  const network = useSelectedNetwork();
  const { data } = useQuery<Delegate[]>({
    queryKey: queryKeys.bakers(network),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? EMPTY_BAKERS;
};

export const useGetBaker = () => {
  const bakers = useBakerList();
  return (rawPkh: string) => bakers.find(baker => baker.address === rawPkh);
};

const usePollingStatus = (): PollingStatus => {
  const { data } = useQuery<PollingStatus>({
    queryKey: queryKeys.pollingStatus(),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? DEFAULT_POLLING_STATUS;
};

export const useIsLoading = () => usePollingStatus().isLoading;

export const useLastTimeUpdated = () => usePollingStatus().lastTimeUpdated;

export const useRefetchTrigger = (): number => {
  const { data } = useQuery<number>({
    queryKey: queryKeys.refetchTrigger(),
    queryFn: skipToken,
    enabled: false,
    gcTime: Infinity,
  });
  return data ?? 0;
};

export const useRefetchPolling = () => {
  const queryClient = useQueryClient();
  return useCallback(() => {
    refetchAllPolling(queryClient);
  }, [queryClient]);
};
