import { type QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { mockNFTToken } from "@maroni/core";
import { type AccountSignals, makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { BLOCK_TIME, MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { getTokenBalances } from "@maroni/tzkt";

import { act, renderHook } from "./testUtils";
import { TOKEN_BALANCES_SAFETY_REFRESH, usePollTokenBalances } from "./usePollTokenBalances";

vi.mock("@maroni/tzkt");

describe("usePollTokenBalances", () => {
  it("fetches token balances and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    vi.mocked(getTokenBalances).mockResolvedValue([
      mockNFTToken(0, mockImplicitAddress(0).pkh),
      mockNFTToken(1, mockImplicitAddress(0).pkh, { balance: "5" }),
      mockNFTToken(0, mockImplicitAddress(1).pkh, { lastLevel: 5 }),
    ]);

    renderHook(() => usePollTokenBalances(), { store, queryClient });

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.tokenBalances(MAINNET))).toBeDefined()
    );

    expect(queryClient.getQueryData(queryKeys.tokenBalances(MAINNET))).toEqual({
      [mockImplicitAddress(0).pkh]: [
        {
          balance: "1",
          contract: "KT1QuofAgnsWffHzLA7D78rxytJruGHDe7XG",
          lastLevel: undefined,
          tokenId: "0",
        },
        {
          balance: "5",
          contract: "KT1CSKPf2jeLpMmrgKquN2bCjBTkAcAdRVDy",
          lastLevel: undefined,
          tokenId: "1",
        },
      ],
      [mockImplicitAddress(1).pkh]: [
        {
          balance: "1",
          contract: "KT1QuofAgnsWffHzLA7D78rxytJruGHDe7XG",
          lastLevel: 5,
          tokenId: "0",
        },
      ],
    });
  });
});

describe("usePollTokenBalances cadence", () => {
  const signalsKey = queryKeys.accountSignals(MAINNET);
  const setSignals = (queryClient: QueryClient, tokens: string | undefined, addressesKey = "") =>
    queryClient.setQueryData<AccountSignals>(signalsKey, {
      addressesKey,
      tokens,
      hasUnstaked: false,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(getTokenBalances).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("polls on every block while the accounts poll gives no signal", async () => {
    renderHook(() => usePollTokenBalances(), {
      store: makeStore(),
      queryClient: makeQueryClient(),
    });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getTokenBalances).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));
    expect(getTokenBalances).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));
    expect(getTokenBalances).toHaveBeenCalledTimes(3);
  });

  it("polls on every block when the signal belongs to other addresses", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, "a", "other-address");
    renderHook(() => usePollTokenBalances(), { store: makeStore(), queryClient });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));

    expect(getTokenBalances).toHaveBeenCalledTimes(2);
  });

  it("waits for the signal to change, with a slow safety refresh", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, "a");
    renderHook(() => usePollTokenBalances(), { store: makeStore(), queryClient });

    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getTokenBalances).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTimeAsync(TOKEN_BALANCES_SAFETY_REFRESH - 1));
    expect(getTokenBalances).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(getTokenBalances).toHaveBeenCalledTimes(2);
  });

  it("refetches right away when the signal changes", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, "a");
    renderHook(() => usePollTokenBalances(), { store: makeStore(), queryClient });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getTokenBalances).toHaveBeenCalledTimes(1);

    act(() => {
      setSignals(queryClient, "b");
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getTokenBalances).toHaveBeenCalledTimes(2);

    // the same signal again is not a change
    act(() => {
      setSignals(queryClient, "b");
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getTokenBalances).toHaveBeenCalledTimes(2);
  });

  it("does not refetch just because the first signal arrives", async () => {
    const queryClient = makeQueryClient();
    renderHook(() => usePollTokenBalances(), { store: makeStore(), queryClient });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(getTokenBalances).toHaveBeenCalledTimes(1);

    act(() => {
      setSignals(queryClient, "a");
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));

    expect(getTokenBalances).toHaveBeenCalledTimes(1);
  });

  it("goes back to polling every block when the signal disappears", async () => {
    const queryClient = makeQueryClient();
    setSignals(queryClient, "a");
    renderHook(() => usePollTokenBalances(), { store: makeStore(), queryClient });
    await act(async () => vi.advanceTimersByTimeAsync(0));

    act(() => {
      setSignals(queryClient, undefined);
    });
    await act(async () => vi.advanceTimersByTimeAsync(BLOCK_TIME));

    expect(getTokenBalances).toHaveBeenCalledTimes(2);
  });
});
