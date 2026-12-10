import { rawAccountFixture } from "@maroni/core";
import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { getAccountsWithLevel, getLatestBlock } from "@maroni/tzkt";

import { renderHook, waitFor } from "./testUtils";
import { usePollAccountStates } from "./usePollAccountStates";

vi.mock("@maroni/tzkt");

describe("usePollAccountStates", () => {
  it("fetches tez balances and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();

    vi.mocked(getAccountsWithLevel).mockResolvedValue({
      level: 123,
      accounts: [
        rawAccountFixture({
          address: mockImplicitAddress(0).pkh,
          balance: 1230,
          stakedBalance: 123,
          unstakedBalance: 321,
          delegate: null,
        }),
        rawAccountFixture({
          address: mockImplicitAddress(1).pkh,
          balance: 6455,
          stakedBalance: 1234,
          unstakedBalance: 3214,
          delegate: { address: mockImplicitAddress(0).pkh },
        }),
        rawAccountFixture({
          address: mockImplicitAddress(2).pkh,
          balance: 8760,
          stakedBalance: 1234,
          unstakedBalance: 3214,
          delegate: { address: mockImplicitAddress(0).pkh, alias: "Some baker" },
        }),
      ],
    });

    renderHook(() => usePollAccountStates(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).toBeDefined()
    );

    expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).toEqual({
      [mockImplicitAddress(0).pkh]: {
        balance: 786,
        stakedBalance: 123,
        delegate: null,
      },
      [mockImplicitAddress(1).pkh]: {
        balance: 2007,
        stakedBalance: 1234,
        delegate: { address: mockImplicitAddress(0).pkh },
      },
      [mockImplicitAddress(2).pkh]: {
        balance: 4312,
        stakedBalance: 1234,
        delegate: { address: mockImplicitAddress(0).pkh, alias: "Some baker" },
      },
    });
  });

  describe("latest block level", () => {
    const address = mockImplicitAddress(0).pkh;
    const account = rawAccountFixture({ address, balance: 10, delegate: null });

    it("takes the level from the accounts response without asking for the latest block", async () => {
      const queryClient = makeQueryClient();
      vi.mocked(getAccountsWithLevel).mockResolvedValue({ accounts: [account], level: 456 });
      vi.mocked(getLatestBlock).mockClear();

      renderHook(() => usePollAccountStates(), { store: makeStore(), queryClient });

      await waitFor(() =>
        expect(queryClient.getQueryData(queryKeys.latestBlock(MAINNET))).toEqual({ level: 456 })
      );
      expect(getLatestBlock).not.toHaveBeenCalled();
    });

    it("asks for the latest block when the indexer response has no level", async () => {
      const queryClient = makeQueryClient();
      vi.mocked(getAccountsWithLevel).mockResolvedValue({ accounts: [account], level: undefined });
      vi.mocked(getLatestBlock).mockResolvedValue({ level: 789, cycle: 12 });

      renderHook(() => usePollAccountStates(), { store: makeStore(), queryClient });

      await waitFor(() =>
        expect(queryClient.getQueryData(queryKeys.latestBlock(MAINNET))).toEqual({
          level: 789,
          cycle: 12,
        })
      );
      expect(getLatestBlock).toHaveBeenCalledWith(MAINNET);
    });

    it("still stores the balances when the latest block cannot be fetched", async () => {
      const queryClient = makeQueryClient();
      vi.mocked(getAccountsWithLevel).mockResolvedValue({ accounts: [account], level: undefined });
      vi.mocked(getLatestBlock).mockRejectedValue(new Error("offline"));

      renderHook(() => usePollAccountStates(), { store: makeStore(), queryClient });

      await waitFor(() =>
        expect(queryClient.getQueryData(queryKeys.accountStates(MAINNET))).toBeDefined()
      );
      expect(queryClient.getQueryData(queryKeys.latestBlock(MAINNET))).toBeUndefined();
    });
  });
});

describe("usePollAccountStates signals", () => {
  it("publishes what the accounts response says about tokens and unstaked tez", async () => {
    const queryClient = makeQueryClient();
    vi.mocked(getAccountsWithLevel).mockResolvedValue({
      level: 456,
      accounts: [
        rawAccountFixture({
          address: mockImplicitAddress(0).pkh,
          unstakedBalance: 5,
          tokenBalancesCount: 2,
          tokenTransfersCount: 7,
        }),
      ],
    });

    renderHook(() => usePollAccountStates(), { store: makeStore(), queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.accountSignals(MAINNET))).toBeDefined()
    );
    expect(queryClient.getQueryData(queryKeys.accountSignals(MAINNET))).toEqual({
      addressesKey: "",
      tokens: `${mockImplicitAddress(0).pkh}:2:7`,
      hasUnstaked: true,
    });
  });
});
