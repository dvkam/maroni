import { rawAccountFixture } from "@maroni/core";
import { makeQueryClient, makeStore, queryKeys } from "@maroni/state";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { getAccounts } from "@maroni/tzkt";

import { renderHook, waitFor } from "./testUtils";
import { usePollAccountStates } from "./usePollAccountStates";

vi.mock("@maroni/tzkt");

describe("usePollAccountStates", () => {
  it("fetches tez balances and stores them in query cache", async () => {
    const store = makeStore();
    const queryClient = makeQueryClient();

    vi.mocked(getAccounts).mockResolvedValue([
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
    ]);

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
});
