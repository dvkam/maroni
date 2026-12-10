import { rawAccountFixture } from "@maroni/core";
import { multisigOperationFixture, multisigsFixture } from "@maroni/multisig";
import { hedgehoge } from "@maroni/test-utils";
import { MAINNET, mockContractAddress, mockImplicitAddress } from "@maroni/tezos";
import { type RawTzktAccount } from "@maroni/tzkt";

import {
  makeQueryClient,
  mergeTokenTransfersData,
  mergeTokensData,
  refetchAllPolling,
  removeAccountsFromCache,
  removePendingOperationsFromCache,
  setAccountSignalsData,
  setAccountStatesData,
  setBakersData,
  setConversionRateData,
  setLatestBlockData,
  setMultisigsData,
  setPendingOperationsData,
  setPollingStatusData,
  setProtocolSettingsData,
  setTokenBalancesData,
  setUnstakeRequestsData,
} from "./cacheHelpers";
import { isPollingQueryKey, queryKeys } from "./queryKeys";
import {
  deriveAccountSignals,
  mergeTokenTransfersMap,
  mergeTokensMap,
  transformAccountStates,
  transformPendingOperations,
  transformProtocolSettings,
  transformTokenBalances,
  transformUnstakeRequests,
} from "./transforms";

describe("queryKeys", () => {
  it("recognizes polling query keys", () => {
    expect(isPollingQueryKey(queryKeys.accountStates(MAINNET))).toBe(true);
    expect(isPollingQueryKey(queryKeys.bakers(MAINNET))).toBe(true);
    expect(isPollingQueryKey(queryKeys.conversionRate())).toBe(true);
    expect(isPollingQueryKey(queryKeys.operations(MAINNET, []))).toBe(false);
    expect(isPollingQueryKey([])).toBe(false);
  });

  it("scopes operations query key by tzktApiUrl so network indexer edits reset pagination", () => {
    const first = queryKeys.operations({ name: "custom", tzktApiUrl: "https://api-a.tzkt.io" }, [
      "tz1abc",
    ]);
    const second = queryKeys.operations({ name: "custom", tzktApiUrl: "https://api-b.tzkt.io" }, [
      "tz1abc",
    ]);
    expect(first).not.toEqual(second);
  });
});

describe("query transforms", () => {
  describe("transformAccountStates", () => {
    it("computes spendable balance by subtracting staked, unstaked, and rollup bonds", () => {
      const pkh = mockImplicitAddress(0).pkh;
      const result = transformAccountStates([
        rawAccountFixture({
          address: pkh,
          balance: 10000,
          stakedBalance: 1000,
          unstakedBalance: 500,
          rollupBonds: 200,
          smartRollupBonds: 300,
          delegate: { address: mockImplicitAddress(1).pkh },
        }),
      ]);

      expect(result).toEqual({
        [pkh]: {
          balance: 8000,
          stakedBalance: 1000,
          delegate: { address: mockImplicitAddress(1).pkh },
        },
      });
    });
  });

  describe("transformTokenBalances", () => {
    it("groups token balances by account address and skips entries with missing fields", () => {
      const pkh = mockImplicitAddress(0).pkh;
      const tb = hedgehoge(mockImplicitAddress(0));
      const tb2 = { ...tb, balance: "999" };
      const result = transformTokenBalances([tb, tb2, { ...tb, balance: null }]);

      expect(result[pkh]).toHaveLength(2);
      expect(result[pkh]![0]).toMatchObject({
        contract: tb.token.contract.address,
        tokenId: tb.token.tokenId,
        balance: tb.balance,
      });
    });
  });

  describe("transformUnstakeRequests", () => {
    it("groups unstake requests by staker address and skips missing staker", () => {
      const pkh = mockImplicitAddress(0).pkh;
      const result = transformUnstakeRequests([
        { cycle: 1, amount: 100, staker: { address: pkh }, status: "pending" },
        { cycle: 2, amount: 200, staker: { address: pkh }, status: "finalizable" },
        { cycle: 3, amount: 300, staker: { address: "" }, status: "pending" },
      ]);

      expect(result).toEqual({
        [pkh]: [
          { cycle: 1, amount: 100, status: "pending" },
          { cycle: 2, amount: 200, status: "finalizable" },
        ],
      });
    });
  });

  describe("transformPendingOperations", () => {
    it("groups operations by bigmapId", () => {
      const op1 = multisigOperationFixture;
      const op2 = { ...multisigOperationFixture, id: "2" };
      const op3 = { ...multisigOperationFixture, bigmapId: 1 };

      expect(transformPendingOperations([op1, op2, op3])).toEqual({
        "0": [op1, op2],
        "1": [op3],
      });
    });
  });

  describe("transformProtocolSettings", () => {
    it("derives unstakeFinalizationDelay from consensusRightsDelay and maxSlashingPeriod", () => {
      expect(
        transformProtocolSettings({
          consensus_rights_delay: 2,
          max_slashing_period: 2,
        })
      ).toEqual({
        unstakeFinalizationDelay: 4,
        consensusRightsDelay: 2,
        tz5AccountEnable: false,
      });
    });

    it("supports Rio denunciation_period + slashing_delay and explicit unstake_finalization_delay", () => {
      expect(
        transformProtocolSettings({
          consensus_rights_delay: 2,
          denunciation_period: 1,
          slashing_delay: 1,
          tz5_account_enable: true,
        })
      ).toEqual({
        unstakeFinalizationDelay: 4,
        consensusRightsDelay: 2,
        tz5AccountEnable: true,
      });
    });
  });

  describe("mergeTokensMap", () => {
    it("merges raw tokens by contract and tokenId without losing existing entries", () => {
      const tb = hedgehoge(mockImplicitAddress(0));
      const merged = mergeTokensMap({}, [tb.token]);

      expect(merged[tb.token.contract.address]?.[tb.token.tokenId]).toBeDefined();
    });
  });

  describe("mergeTokenTransfersMap", () => {
    it("maps transfers by transactionId and skips transfers without transactionId", () => {
      const tb = hedgehoge(mockImplicitAddress(0));
      const transfers = mergeTokenTransfersMap(undefined, [
        {
          id: 1,
          level: 1,
          timestamp: "2024-01-01T00:00:00Z",
          transactionId: 100,
          token: tb.token,
          amount: "10",
        },
        {
          id: 2,
          level: 1,
          timestamp: "2024-01-01T00:00:00Z",
          token: tb.token,
          amount: "20",
        },
      ]);

      expect(transfers).toHaveProperty("100");
      expect(transfers[100]).toMatchObject({ id: 1, amount: "10" });
      expect(Object.keys(transfers)).toHaveLength(1);
    });
  });
});

describe("cacheHelpers", () => {
  it("sets and cleans up query cache entries", () => {
    const queryClient = makeQueryClient();
    const pkh0 = mockImplicitAddress(0).pkh;
    const pkh1 = mockImplicitAddress(1).pkh;
    const tb = hedgehoge(mockImplicitAddress(0));

    setAccountStatesData(queryClient, MAINNET, [
      rawAccountFixture({ address: pkh0, balance: 100 }),
      rawAccountFixture({ address: pkh1, balance: 200 }),
    ]);
    setTokenBalancesData(queryClient, MAINNET, [tb]);
    setUnstakeRequestsData(queryClient, MAINNET, [
      { cycle: 1, amount: 10, staker: { address: pkh0 }, status: "pending" },
    ]);
    setLatestBlockData(queryClient, MAINNET, { level: 5, cycle: 1 });
    setBakersData(queryClient, MAINNET, []);
    setConversionRateData(queryClient, 1.5);
    setProtocolSettingsData(queryClient, MAINNET, {
      unstakeFinalizationDelay: 4,
      consensusRightsDelay: 2,
      tz5AccountEnable: false,
    });
    setMultisigsData(queryClient, MAINNET, multisigsFixture);
    setPendingOperationsData(queryClient, MAINNET, [
      multisigOperationFixture,
      { ...multisigOperationFixture, bigmapId: 1 },
    ]);
    mergeTokensData(queryClient, MAINNET, [tb.token]);
    mergeTokenTransfersData(queryClient, MAINNET, [
      {
        id: 1,
        level: 1,
        timestamp: "2024-01-01T00:00:00Z",
        transactionId: 10,
        token: tb.token,
        amount: "5",
      },
    ]);
    setPollingStatusData(queryClient, { isLoading: true, lastTimeUpdated: "12:00:00" });

    refetchAllPolling(queryClient);
    expect(queryClient.getQueryData(queryKeys.refetchTrigger())).toBe(1);

    removeAccountsFromCache(queryClient, MAINNET, [pkh0]);
    expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).not.toHaveProperty(pkh0);
    expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).toHaveProperty(pkh1);
    expect(queryClient.getQueryData(queryKeys.tokenBalances(MAINNET))).not.toHaveProperty(pkh0);
    expect(queryClient.getQueryData(queryKeys.unstakeRequests(MAINNET))).not.toHaveProperty(pkh0);

    removePendingOperationsFromCache(queryClient, MAINNET, ["0"]);
    expect(queryClient.getQueryData(queryKeys.pendingOperations(MAINNET))).not.toHaveProperty("0");
    expect(queryClient.getQueryData(queryKeys.pendingOperations(MAINNET))).toHaveProperty("1");
  });

  it("keeps observerless cache-only entries (tokens, tokenTransfers, pollingStatus) past default 5-minute gcTime", () => {
    vi.useFakeTimers();
    try {
      const queryClient = makeQueryClient();
      const tb = hedgehoge(mockImplicitAddress(0));

      mergeTokensData(queryClient, MAINNET, [tb.token]);
      mergeTokenTransfersData(queryClient, MAINNET, [
        {
          id: 1,
          level: 1,
          timestamp: "2024-01-01T00:00:00Z",
          transactionId: 10,
          token: tb.token,
          amount: "5",
        },
      ]);
      setPollingStatusData(queryClient, { isLoading: false, lastTimeUpdated: "12:00:00" });

      vi.advanceTimersByTime(10 * 60 * 1000);

      expect(queryClient.getQueryData(queryKeys.tokens(MAINNET))).toBeDefined();
      expect(queryClient.getQueryData(queryKeys.tokenTransfers(MAINNET))).toHaveProperty("10");
      expect(queryClient.getQueryData(queryKeys.pollingStatus())).toEqual({
        isLoading: false,
        lastTimeUpdated: "12:00:00",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

const row = (address: string, props: Partial<RawTzktAccount> = {}): RawTzktAccount =>
  rawAccountFixture({
    address,
    unstakedBalance: 0,
    tokenBalancesCount: 1,
    tokenTransfersCount: 2,
    ...props,
  });

const omit = <K extends keyof RawTzktAccount>(
  account: RawTzktAccount,
  key: K
): Omit<RawTzktAccount, K> => {
  const { [key]: _removed, ...rest } = account;
  return rest;
};

describe("deriveAccountSignals", () => {
  const a = mockImplicitAddress(0).pkh;
  const b = mockImplicitAddress(1).pkh;
  it("remembers which addresses the signals belong to", () => {
    expect(deriveAccountSignals([a, b], []).addressesKey).toBe(`${a},${b}`);
  });

  it("changes the token signal when a counter changes, a row appears or a row disappears", () => {
    const base = deriveAccountSignals([a, b], [row(a), row(b)]).tokens;

    expect(deriveAccountSignals([a, b], [row(a), row(b)]).tokens).toBe(base);
    expect(deriveAccountSignals([a, b], [row(b), row(a)]).tokens).toBe(base);
    expect(
      deriveAccountSignals([a, b], [row(a), row(b, { tokenTransfersCount: 3 })]).tokens
    ).not.toBe(base);
    expect(
      deriveAccountSignals([a, b], [row(a), row(b, { tokenBalancesCount: 0 })]).tokens
    ).not.toBe(base);
    expect(deriveAccountSignals([a, b], [row(a)]).tokens).not.toBe(base);
  });

  it("has a token signal for addresses TzKT doesn't know", () => {
    expect(deriveAccountSignals([a], []).tokens).toBe("");
  });

  it("has no token signal when TzKT doesn't report the counters", () => {
    expect(
      deriveAccountSignals([a, b], [row(a), omit(row(b), "tokenTransfersCount")]).tokens
    ).toBeUndefined();
    expect(deriveAccountSignals([a], [omit(row(a), "tokenBalancesCount")]).tokens).toBeUndefined();
  });

  it("knows whether anything is unstaked", () => {
    expect(deriveAccountSignals([a, b], []).hasUnstaked).toBe(false);
    expect(deriveAccountSignals([a, b], [row(a), row(b)]).hasUnstaked).toBe(false);
    expect(deriveAccountSignals([a, b], [row(a), row(b, { unstakedBalance: 1 })]).hasUnstaked).toBe(
      true
    );
  });

  it("treats the null unstaked balance of contracts as nothing unstaked", () => {
    const contract = { ...row(mockContractAddress(0).pkh), unstakedBalance: null };

    expect(deriveAccountSignals([a], [row(a), contract]).hasUnstaked).toBe(false);
  });

  it("does not know when the unstaked balance is missing", () => {
    expect(
      deriveAccountSignals([a], [omit(row(a), "unstakedBalance")]).hasUnstaked
    ).toBeUndefined();
  });
});

describe("account signals cache entry", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is not garbage-collected while nothing observes it", async () => {
    vi.useFakeTimers();
    const queryClient = makeQueryClient();
    const signals = { addressesKey: "a", tokens: "a:1:2", hasUnstaked: false };
    setAccountSignalsData(queryClient, MAINNET, signals);

    // well past the default 5 minute gcTime; nothing but the cache subscribes to this entry
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(queryClient.getQueryData(queryKeys.accountSignals(MAINNET))).toEqual(signals);
  });
});

describe("latest block cache entry", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is not garbage-collected while nothing observes it", async () => {
    vi.useFakeTimers();
    const queryClient = makeQueryClient();
    setLatestBlockData(queryClient, MAINNET, { level: 5 });

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(queryClient.getQueryData(queryKeys.latestBlock(MAINNET))).toEqual({ level: 5 });
  });
});
