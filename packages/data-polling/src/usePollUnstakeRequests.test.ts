import { type QueryClient } from "@tanstack/react-query";
import { mockImplicitAccount } from "@maroni/core";
import {
  type AccountSignals,
  addTestAccount,
  makeQueryClient,
  makeStore,
  queryKeys,
} from "@maroni/state";
import { BLOCK_TIME, MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { getPendingUnstakeRequests } from "@maroni/tzkt";

import { act, renderHook, waitFor } from "./testUtils";
import { UNSTAKE_REQUESTS_SAFETY_REFRESH, usePollUnstakeRequests } from "./usePollUnstakeRequests";

vi.mock("@maroni/tzkt");

describe("usePollUnstakeRequests", () => {
  it("fetches the latest unstake requests for all accounts and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    addTestAccount(store, mockImplicitAccount(0));
    vi.mocked(getPendingUnstakeRequests).mockResolvedValue([
      {
        staker: { address: mockImplicitAddress(0).pkh },
        amount: 123,
        cycle: 1,
        status: "finalizable",
      },
      {
        staker: { address: mockImplicitAddress(1).pkh },
        amount: 321,
        cycle: 1,
        status: "finalizable",
      },
      {
        staker: { address: mockImplicitAddress(1).pkh },
        amount: 3214,
        cycle: 3,
        status: "finalizable",
      },
    ]);

    renderHook(() => usePollUnstakeRequests(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.unstakeRequests(MAINNET))).toBeDefined()
    );
    expect(queryClient.getQueryData(queryKeys.unstakeRequests(MAINNET))).toEqual({
      [mockImplicitAddress(0).pkh]: [{ amount: 123, cycle: 1, status: "finalizable" }],
      [mockImplicitAddress(1).pkh]: [
        { amount: 321, cycle: 1, status: "finalizable" },
        { amount: 3214, cycle: 3, status: "finalizable" },
      ],
    });
  });
});

describe("usePollUnstakeRequests cadence", () => {
  const signalsKey = queryKeys.accountSignals(MAINNET);
  const setSignals = (
    queryClient: QueryClient,
    hasUnstaked: boolean | undefined,
    addressesKey = ""
  ) =>
    queryClient.setQueryData<AccountSignals>(signalsKey, {
      addressesKey,
      tokens: undefined,
      hasUnstaked,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(getPendingUnstakeRequests).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("polls on every block while it is unknown whether anything is unstaked", async () => {
    renderHook(() => usePollUnstakeRequests(), {
      store: makeStore(),
      queryClient: makeQueryClient(),
    });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));

    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(2);
  });

  it("polls on every block while something is unstaked", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, true);
    renderHook(() => usePollUnstakeRequests(), { store: makeStore(), queryClient });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));

    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(3);
  });

  it("only re-checks slowly while nothing is unstaked", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, false);
    renderHook(() => usePollUnstakeRequests(), { store: makeStore(), queryClient });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTimeAsync(UNSTAKE_REQUESTS_SAFETY_REFRESH - 1));
    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(2);
  });

  it("refetches right away when tez get unstaked or the last request is finalized", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, false);
    renderHook(() => usePollUnstakeRequests(), { store: makeStore(), queryClient });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(1);

    act(() => {
      setSignals(queryClient, true);
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(2);

    act(() => {
      setSignals(queryClient, false);
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(3);
  });

  it("ignores a signal computed for other addresses", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, false, "other-address");
    renderHook(() => usePollUnstakeRequests(), { store: makeStore(), queryClient });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));

    expect(getPendingUnstakeRequests).toHaveBeenCalledTimes(2);
  });
});
