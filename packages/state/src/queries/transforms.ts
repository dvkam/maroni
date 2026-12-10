import {
  type Token,
  type TokenBalance,
  type TokenBalanceWithToken,
  type TokenId,
  fromRawToken,
  fromRawTokenBalance,
} from "@maroni/core";
import { type MultisigOperation, type MultisigPendingOperations } from "@maroni/multisig";
import { type RawPkh } from "@maroni/tezos";
import {
  type RawTzktAccount,
  type RawTzktTokenBalance,
  type RawTzktTokenInfo,
  type RawTzktTokenTransfer,
  type RawTzktUnstakeRequest,
  type TzktAlias,
} from "@maroni/tzkt";

export type AccountBalanceInfo = {
  delegate: TzktAlias | null;
  balance: number;
  stakedBalance: number;
};

export type AccountStatesMap = Record<RawPkh, AccountBalanceInfo | undefined>;

export type AccountTokenBalancesMap = Record<RawPkh, TokenBalance[] | undefined>;

export type UnstakeRequest = Omit<RawTzktUnstakeRequest, "staker">;

export type AccountUnstakeRequestsMap = Record<RawPkh, UnstakeRequest[] | undefined>;

export type AccountState = {
  delegate?: TzktAlias | null;
  balance?: number;
  stakedBalance?: number;
  tokens?: TokenBalance[];
  unstakeRequests?: UnstakeRequest[];
};

export type BlockInfo = {
  level?: number;
  cycle?: number;
};

export type ProtocolSettings = {
  // cycles until an unstake request becomes finalizable; exposed directly by the RPC
  // since Rio (022), previously max_slashing_period + consensus_rights_delay
  unstakeFinalizationDelay: number;
  consensusRightsDelay: number;
  tz5AccountEnable: boolean;
};

export const DEFAULT_PROTOCOL_SETTINGS: ProtocolSettings = {
  unstakeFinalizationDelay: 4,
  consensusRightsDelay: 2,
  tz5AccountEnable: false,
};

export type RawProtocolConstants = {
  consensus_rights_delay: number;
  max_slashing_period?: number;
  denunciation_period?: number;
  slashing_delay?: number;
  unstake_finalization_delay?: number;
  tz5_account_enable?: boolean;
};

export type TokensMap = Record<RawPkh, Record<TokenId, Token> | undefined>;

export type TokenTransfersMap = Record<number, RawTzktTokenTransfer | undefined>;

export type PollingStatus = {
  isLoading: boolean;
  lastTimeUpdated: string | null;
};

export const DEFAULT_POLLING_STATUS: PollingStatus = {
  isLoading: false,
  lastTimeUpdated: null,
};

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const transformAccountStates = (rawAccounts: RawTzktAccount[]): AccountStatesMap => {
  const result: AccountStatesMap = {};

  for (const accountInfo of rawAccounts) {
    const {
      balance: totalBalance,
      address,
      delegate,
      stakedBalance,
      unstakedBalance,
      rollupBonds,
      smartRollupBonds,
    } = accountInfo;

    const balance = totalBalance - stakedBalance - unstakedBalance - rollupBonds - smartRollupBonds;

    result[address] = { delegate, balance, stakedBalance };
  }

  return result;
};

/**
 * What the latest accounts response says about data that is fetched separately, so the pollers of
 * that data can wait for a reason to run instead of asking again on every block.
 */
export type AccountSignals = {
  /** The addresses the signals were computed for, joined by ",". */
  addressesKey: string;
  /**
   * Changes whenever a token balance of one of the addresses may have changed (TzKT derives token
   * balances from recorded transfers, and counts both). `undefined` when TzKT didn't report the
   * counters, in which case token balances must keep being polled.
   */
  tokens: string | undefined;
  /**
   * Whether one of the addresses has unstaked tez that is not finalized yet, i.e. whether there can
   * be any pending unstake request. `undefined` when unknown.
   */
  hasUnstaked: boolean | undefined;
};

// TzKT reports `null` instead of a number for the unstaked balance of accounts that can't stake
// (contracts), and an indexer may omit the counters, so be lenient about what a row contains.
type AccountSignalsRow = Omit<RawTzktAccount, "unstakedBalance"> & {
  unstakedBalance?: number | null;
};

export const deriveAccountSignals = (
  addresses: RawPkh[],
  rawAccounts: AccountSignalsRow[]
): AccountSignals => {
  const hasCounters = rawAccounts.every(
    ({ tokenBalancesCount, tokenTransfersCount }) =>
      typeof tokenBalancesCount === "number" && typeof tokenTransfersCount === "number"
  );
  // An address TzKT doesn't know has no row (and no tokens). A row appearing later changes the
  // signal, as does any change of the counters.
  const tokens = hasCounters
    ? rawAccounts
        .map(
          ({ address, tokenBalancesCount, tokenTransfersCount }) =>
            `${address}:${tokenBalancesCount}:${tokenTransfersCount}`
        )
        // oxlint-disable-next-line unicorn/no-array-sort -- map() made a copy; toSorted() is unconfirmed on mobile
        .sort()
        .join(",")
    : undefined;

  const hasUnstakedField = rawAccounts.every(
    ({ unstakedBalance }) => unstakedBalance === null || typeof unstakedBalance === "number"
  );
  const hasUnstaked = hasUnstakedField
    ? rawAccounts.some(({ unstakedBalance }) => (unstakedBalance ?? 0) > 0)
    : undefined;

  return { addressesKey: addresses.join(","), tokens, hasUnstaked };
};

export const transformTokenBalances = (
  rawTokenBalances: RawTzktTokenBalance[]
): AccountTokenBalancesMap => {
  const groupedByPkh = rawTokenBalances.reduce<Record<string, RawTzktTokenBalance[]>>(
    (acc, tokenBalance) => {
      (acc[tokenBalance.account.address] ??= []).push(tokenBalance);
      return acc;
    },
    {}
  );

  const result: AccountTokenBalancesMap = {};
  for (const [pkh, balances] of Object.entries(groupedByPkh)) {
    result[pkh] = balances
      .map(fromRawTokenBalance)
      .filter((tb): tb is TokenBalanceWithToken => Boolean(tb))
      .map(({ balance, contract, tokenId, lastLevel }) => ({
        balance,
        contract,
        tokenId,
        lastLevel,
      }));
  }

  return result;
};

export const transformUnstakeRequests = (
  rawRequests: RawTzktUnstakeRequest[]
): AccountUnstakeRequestsMap => {
  const groupedByPkh = rawRequests.reduce<Record<string, RawTzktUnstakeRequest[]>>((acc, req) => {
    if (!req.staker.address) {
      return acc;
    }
    (acc[req.staker.address] ??= []).push(req);
    return acc;
  }, {});

  const result: AccountUnstakeRequestsMap = {};
  for (const [pkh, unstakeRequests] of Object.entries(groupedByPkh)) {
    const requests = unstakeRequests.map(({ staker: _, ...rest }) => rest);
    requests.sort((a, b) => a.cycle - b.cycle);
    result[pkh] = requests;
  }

  return result;
};

export const transformPendingOperations = (
  operations: MultisigOperation[]
): MultisigPendingOperations =>
  operations.reduce<MultisigPendingOperations>((acc, operation) => {
    (acc[operation.bigmapId] ??= []).push(operation);
    return acc;
  }, {});

export const transformProtocolSettings = (constants: RawProtocolConstants): ProtocolSettings => {
  // Rio (022) split max_slashing_period into denunciation_period + slashing_delay
  // and exposes the derived unstake_finalization_delay constant directly.
  const consensusRightsDelay = constants.consensus_rights_delay;
  const maxSlashingPeriod =
    constants.max_slashing_period ??
    (constants.denunciation_period ?? 1) + (constants.slashing_delay ?? 1);
  const unstakeFinalizationDelay =
    constants.unstake_finalization_delay ?? maxSlashingPeriod + consensusRightsDelay;

  return {
    unstakeFinalizationDelay,
    consensusRightsDelay,
    tz5AccountEnable: Boolean(constants.tz5_account_enable),
  };
};

export const mergeTokensMap = (
  prev: TokensMap | undefined,
  rawTokens: RawTzktTokenInfo[]
): TokensMap => {
  const next: TokensMap = {};
  if (prev) {
    for (const [contract, tokensById] of Object.entries(prev)) {
      if (tokensById) {
        next[contract] = { ...tokensById };
      }
    }
  }

  rawTokens
    .map(fromRawToken)
    .filter((token): token is Token => Boolean(token))
    .forEach(token => {
      if (UNSAFE_KEYS.has(token.contract) || UNSAFE_KEYS.has(token.tokenId)) {
        return;
      }
      const contractTokens = Object.hasOwn(next, token.contract)
        ? (next[token.contract] ?? (next[token.contract] = {}))
        : (next[token.contract] = {});
      contractTokens[token.tokenId] = token;
    });

  return next;
};

export const mergeTokenTransfersMap = (
  prev: TokenTransfersMap | undefined,
  transfers: RawTzktTokenTransfer[]
): TokenTransfersMap => {
  const next: TokenTransfersMap = { ...prev };
  for (const transfer of transfers) {
    if (transfer.transactionId !== undefined) {
      next[transfer.transactionId] = transfer;
    }
  }
  return next;
};
