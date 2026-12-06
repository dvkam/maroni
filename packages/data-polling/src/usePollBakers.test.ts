import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET } from "@maroni/tezos";
import { getBakers } from "@maroni/tzkt";

import { renderHook, waitFor } from "./testUtils";
import { usePollBakers } from "./usePollBakers";

vi.mock("@maroni/tzkt");

describe("usePollBakers", () => {
  it("fetches baker data and stores it in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();
    const mockBakers = [
      {
        address: "tz1KkkHxdHByHRB7x1qMUthmU38fUmCrwnZW",
        name: "Unknown baker",
        stakingBalance: 7699672384,
      },
      {
        address: "tz1brWSr91ZygR4gi5o19yo8QMff926y2B5e",
        name: "AgeaenesBakery",
        stakingBalance: 6502794063,
      },
      {
        address: "tz1cvmzqGMyNpr2TSfk7g9DxSns2A5eM2fo5",
        name: "Unknown baker",
        stakingBalance: 1,
      },
    ];
    vi.mocked(getBakers).mockResolvedValue(mockBakers);

    renderHook(() => usePollBakers(), { store, queryClient });

    await waitFor(() => expect(queryClient.getQueryData(queryKeys.bakers(MAINNET))).toBeDefined());
    expect(queryClient.getQueryData(queryKeys.bakers(MAINNET))).toEqual(mockBakers);
  });

  it("logs a query error only once across re-renders", async () => {
    const store = makeStore();
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getBakers).mockRejectedValue(
      new Error('Fetching data from tzkt failed with: 400, {"code":400,"errors":{"sort":"bad"}}')
    );

    const { rerender } = renderHook(() => usePollBakers(), { store });

    await waitFor(() => expect(store.getState().errors).toHaveLength(1));
    rerender();
    rerender();
    expect(store.getState().errors).toHaveLength(1);
    consoleErrorSpy.mockRestore();
  });
});
