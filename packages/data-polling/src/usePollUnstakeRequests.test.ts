import { mockImplicitAccount } from "@maroni/core";
import { addTestAccount, makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { getPendingUnstakeRequests } from "@maroni/tzkt";

import { renderHook, waitFor } from "./testUtils";
import { usePollUnstakeRequests } from "./usePollUnstakeRequests";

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
